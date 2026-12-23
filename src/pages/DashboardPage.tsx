import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, ChefHat, Heart, Plus } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useHouseholdSync } from '../hooks/useHouseholdSync.ts';
import { formatInr, getStatusLabel, getStatusTextClass } from '../lib/formatters.ts';
import type { PantryItemDTO } from '../shared/constants.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';

interface DashboardData {
  summary: {
    totalPantryItems: number;
    expiringSoonCount: number;
    expiredCount: number;
    monthlyGrocerySpendInr: number;
    monthlyWasteKg: number;
    totalWasteKg: number;
    moneySavedInr: number;
    moneyWastedInr: number;
    wasteDeltaPct: number;
    unreadNotifications: number;
    sustainabilityScore: number;
    monthlyBudgetInr: number;
    monthlyWasteGoalKg: number;
  };
  expiringItems: PantryItemDTO[];
  expiredItems: PantryItemDTO[];
  insights: string[];
  suggestedRecipes: Array<{
    title: string;
    cuisine: string;
    prepTimeMinutes: number;
    estimatedCostInr: number;
    expiringBenefitSummary: string;
    imageUrl: string | null;
  }>;
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncTick, setSyncTick] = useState(0);

  useHouseholdSync(['pantry', 'waste', 'household'], () => {
    setSyncTick((t) => t + 1);
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (syncTick === 0) setLoading(true);
        const res = await authFetch('/api/analytics/dashboard');
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Could not load dashboard.');
        }
        const json = await res.json();
        if (active) {
          setData(json);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [syncTick]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-[#E2E8E5] bg-white" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl border border-[#E2E8E5] bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        {error || 'Dashboard data is currently unavailable.'}
      </div>
    );
  }

  const { summary, expiringItems, expiredItems, insights, suggestedRecipes } = data;
  const budgetPct = Math.min(
    100,
    Math.round((summary.monthlyGrocerySpendInr / Math.max(1, summary.monthlyBudgetInr)) * 100),
  );
  const wasteGoalPct = Math.min(
    100,
    Math.round((summary.monthlyWasteKg / Math.max(0.1, summary.monthlyWasteGoalKg)) * 100),
  );

  const summaryCards = [
    { label: 'Total Pantry Items', value: String(summary.totalPantryItems), note: 'Active tracked items', accent: 'text-slate-900' },
    { label: 'Expiring Soon', value: String(summary.expiringSoonCount), note: 'Within 7 days', accent: summary.expiringSoonCount > 0 ? 'text-amber-700' : 'text-slate-900' },
    { label: 'Expired Items', value: String(summary.expiredCount), note: 'Review & log waste', accent: summary.expiredCount > 0 ? 'text-red-700' : 'text-slate-900' },
    { label: 'Monthly Spend', value: formatInr(summary.monthlyGrocerySpendInr), note: `${budgetPct}% of ₹${Math.round(summary.monthlyBudgetInr).toLocaleString('en-IN')}`, accent: 'text-slate-900' },
    { label: 'Food Waste (Month)', value: `${summary.monthlyWasteKg} kg`, note: summary.wasteDeltaPct < 0 ? `${Math.abs(summary.wasteDeltaPct)}% lower vs last mo` : `Goal: ≤ ${summary.monthlyWasteGoalKg} kg`, accent: summary.monthlyWasteKg > summary.monthlyWasteGoalKg ? 'text-red-700' : 'text-slate-900' },
    { label: 'Value Saved', value: formatInr(summary.moneySavedInr), note: 'Logged as consumed', accent: 'text-emerald-700' },
  ];

  return (
    <div className="space-y-8">
      {/* Top Attribution */}
      <div className="flex justify-end">
        <p className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-gradient-to-r from-amber-50 via-rose-50 to-emerald-50 px-3.5 py-1.5 text-xs font-semibold tracking-tight text-slate-800 shadow-xs">
          <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" aria-hidden="true" />
          <span>
            This was made with <span className="text-rose-600">love</span> by{' '}
            <span className="font-bold text-emerald-700">Mallesh..</span>
          </span>
        </p>
      </div>

      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Household overview</h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time pantry health, upcoming expirations, and INR savings from your database.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/pantry"
            className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8E5] bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add groceries</span>
          </Link>
          <Link
            to="/recipes"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
          >
            <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cook expiring items</span>
          </Link>
        </div>
      </div>

      {/* 6 Summary KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-[#E2E8E5] bg-white p-4"
          >
            <p className="text-xs font-medium text-slate-500">{card.label}</p>
            <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${card.accent}`}>
              {card.value}
            </p>
            <p className="mt-1 text-xs text-slate-500">{card.note}</p>
          </div>
        ))}
      </section>

      {/* Main Split: Expiring Items Table + Smart Insights & Goal Progress */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Expiration Priority Table */}
        <section className="overflow-hidden rounded-xl border border-[#E2E8E5] bg-white lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#E2E8E5] px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Priority expiration queue</h2>
              <p className="text-xs text-slate-500">Use these ingredients first to minimize waste</p>
            </div>
            <Link
              to="/pantry"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {expiringItems.length === 0 && expiredItems.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700">Everything is fresh</p>
              <p className="mt-1 text-xs text-slate-500">
                No pantry items expire within the next 7 days.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2E8E5] bg-[#F8FAF9] text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Item</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3 text-right">Quantity</th>
                    <th className="px-5 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]">
                  {[...expiredItems, ...expiringItems].slice(0, 6).map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">{item.category}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{item.storageLocation}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {item.quantity} {item.unit}
                      </td>
                      <td className={`px-5 py-3 text-right text-xs whitespace-nowrap ${getStatusTextClass(item.status)}`}>
                        {getStatusLabel(item.status, item.daysRemaining)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Insights & Sustainability Progress */}
        <section className="flex flex-col justify-between gap-6 lg:col-span-5">
          <div className="rounded-xl border border-[#E2E8E5] bg-white p-5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">Actionable insights</h2>
            </div>
            <ul className="mt-4 divide-y divide-[#E2E8E5]">
              {insights.length > 0 ? (
                insights.map((text, idx) => (
                  <li key={idx} className="py-3 first:pt-0 last:pb-0 text-sm leading-relaxed text-slate-700">
                    {text}
                  </li>
                ))
              ) : (
                <li className="py-2 text-sm text-slate-500">
                  Log more consumed or wasted items to unlock personalized household trends.
                </li>
              )}
            </ul>
          </div>

          <div className="rounded-xl border border-[#E2E8E5] bg-white p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-slate-900">Monthly sustainability</h2>
              <span className="font-mono text-lg font-semibold text-emerald-700 tabular-nums">
                {summary.sustainabilityScore}/100
              </span>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>Monthly waste target</span>
                  <span className="font-mono tabular-nums">
                    {summary.monthlyWasteKg} / {summary.monthlyWasteGoalKg} kg
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      summary.monthlyWasteKg > summary.monthlyWasteGoalKg
                        ? 'bg-red-500'
                        : 'bg-emerald-600'
                    }`}
                    style={{ width: `${wasteGoalPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>Monthly grocery budget</span>
                  <span className="font-mono tabular-nums">
                    {formatInr(summary.monthlyGrocerySpendInr)} / {formatInr(summary.monthlyBudgetInr)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-slate-700 transition-all"
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
              </div>
            </div>

            <Link
              to="/analytics"
              className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              <span>Explore charts &amp; badges</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>

      {/* Recommended Tonight Section */}
      {suggestedRecipes.length > 0 && (
        <section>
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Recommended to cook next</h2>
              <p className="text-xs text-slate-500">Matched to your pantry and expiring ingredients</p>
            </div>
            <Link
              to="/recipes"
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              Open Recipe Studio
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {suggestedRecipes.map((r) => (
              <Link
                key={r.title}
                to="/recipes"
                className="group flex flex-col overflow-hidden rounded-xl border border-[#E2E8E5] bg-white transition-colors hover:border-emerald-300 sm:flex-row"
              >
                <div className="sm:w-44 shrink-0 overflow-hidden bg-slate-100">
                  <ResilientImage
                    src={r.imageUrl}
                    alt={r.title}
                    fallbackTitle={r.title}
                    className="h-40 w-full object-cover transition-transform duration-300 group-hover:scale-105 sm:h-full"
                  />
                </div>
                <div className="flex flex-col justify-between p-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      {r.cuisine} · {r.prepTimeMinutes} min · {formatInr(r.estimatedCostInr)}
                    </p>
                    <h3 className="mt-1 text-base font-semibold text-slate-900">{r.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-emerald-800">
                      {r.expiringBenefitSummary}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

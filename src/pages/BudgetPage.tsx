import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Calendar,
  Check,
  Download,
  IndianRupee,
  Loader2,
  Pencil,
  Printer,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useHouseholdSync } from '../hooks/useHouseholdSync.ts';
import { authFetch } from '../lib/firebase.ts';
import { formatInr } from '../lib/formatters.ts';

interface BudgetCategoryRow {
  category: string;
  spendInr: number;
  wastedInr: number;
  consumedValueInr: number;
  purchaseCount: number;
  shareOfSpendPct: number;
}

interface TopWasteCostItem {
  itemName: string;
  category: string;
  wastedKg: number;
  wastedInr: number;
  events: number;
  shareOfWastePct: number;
  topReason: string;
}

interface MonthlyPurchaseRow {
  id: number;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  purchasePriceInr: number;
  purchaseDate: string;
  expirationDate: string;
  storageLocation: string;
}

interface MonthlyHistoryPoint {
  monthKey: string;
  monthLabel: string;
  spendInr: number;
  wastedInr: number;
  budgetInr: number;
  overBudget: boolean;
}

interface BudgetInsightsDTO {
  monthKey: string;
  monthLabel: string;
  availableMonths: Array<{ key: string; label: string }>;
  budgetInr: number;
  spendInr: number;
  remainingInr: number;
  utilizationPct: number;
  projectedMonthEndInr: number;
  isCurrentMonth: boolean;
  daysElapsed: number;
  daysInMonth: number;
  status: 'on_track' | 'approaching' | 'over_budget';
  wastedInr: number;
  wastedKg: number;
  consumedValueInr: number;
  wasteShareOfSpendPct: number;
  avgPurchaseInr: number;
  purchaseCount: number;
  prevMonthSpendInr: number;
  prevMonthDeltaPct: number | null;
  categoryBreakdown: BudgetCategoryRow[];
  topWasteCostItems: TopWasteCostItem[];
  purchases: MonthlyPurchaseRow[];
  monthlyHistory: MonthlyHistoryPoint[];
}

export function BudgetPage() {
  const { profile, setProfileState } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [data, setData] = useState<BudgetInsightsDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetFeedback, setBudgetFeedback] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');

  const loadInsights = useCallback(async (monthKey: string) => {
    try {
      setLoading(true);
      setError(null);
      const res = await authFetch(`/api/analytics/budget-insights?month=${encodeURIComponent(monthKey)}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not load monthly budget insights.');
      }
      setData(body as BudgetInsightsDTO);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load budget insights.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInsights(selectedMonth);
  }, [loadInsights, selectedMonth]);

  useHouseholdSync(['pantry', 'waste'], () => {
    void loadInsights(selectedMonth);
  });

  const filteredPurchases = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.purchases;
    return data.purchases.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.storageLocation.toLowerCase().includes(q),
    );
  }, [data, searchQuery]);

  const handleSaveBudget = async (e: FormEvent) => {
    e.preventDefault();
    const numeric = Number(budgetDraft);
    if (!Number.isFinite(numeric) || numeric < 500) {
      setError('Enter a monthly budget of at least ₹500.');
      return;
    }
    try {
      setSavingBudget(true);
      setError(null);
      setBudgetFeedback(null);
      const res = await authFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ monthlyBudgetInr: numeric }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not update monthly budget.');
      }
      if (body.profile) {
        setProfileState(body.profile);
      }
      setEditingBudget(false);
      setBudgetFeedback(`Monthly budget updated to ${formatInr(numeric)}.`);
      await loadInsights(selectedMonth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save monthly budget.');
    } finally {
      setSavingBudget(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      setExportingCsv(true);
      setError(null);
      const res = await authFetch(
        `/api/analytics/budget-insights/export.csv?month=${encodeURIComponent(selectedMonth)}`,
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not export CSV summary.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `smart-pantry-budget-${selectedMonth}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed.');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportPdf = async () => {
    try {
      setExportingPdf(true);
      setError(null);
      const res = await authFetch(
        `/api/analytics/budget-insights/export.pdf?month=${encodeURIComponent(selectedMonth)}`,
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not export PDF summary.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `smart-pantry-budget-${selectedMonth}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExportingPdf(false);
    }
  };

  const progressColor =
    data?.status === 'over_budget'
      ? 'bg-red-600'
      : data?.status === 'approaching'
        ? 'bg-amber-500'
        : 'bg-emerald-600';

  const statusText =
    data?.status === 'over_budget'
      ? 'Over budget'
      : data?.status === 'approaching'
        ? 'Approaching limit'
        : 'On track';

  const statusTone =
    data?.status === 'over_budget'
      ? 'text-red-700'
      : data?.status === 'approaching'
        ? 'text-amber-700'
        : 'text-emerald-700';

  return (
    <div className="space-y-6">
      {/* Print-only report title */}
      <div className="hidden border-b border-slate-300 pb-4 print:block">
        <h1 className="text-xl font-bold text-slate-900">
          Smart Pantry AI — Monthly Budget &amp; Spending Summary
        </h1>
        <p className="mt-1 text-xs text-slate-600">
          {profile?.householdName || 'My Household'} · {data?.monthLabel || selectedMonth} · Generated{' '}
          {new Date().toLocaleDateString('en-IN')}
        </p>
      </div>

      {/* Screen header & controls */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Budget &amp; Spending Insights</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track actual INR grocery spend from pantry purchases and receipts against your monthly budget.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex items-center">
            <Calendar className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Select month"
              className="rounded-lg border border-[#E2E8E5] bg-white py-2 pl-8 pr-7 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
              {(data?.availableMonths ?? [{ key: selectedMonth, label: selectedMonth }]).map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={exportingCsv || loading || !data}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8E5] bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          >
            {exportingCsv ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            )}
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={exportingPdf || loading || !data}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {exportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{exportingPdf ? 'Generating…' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {budgetFeedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 print:hidden">
          {budgetFeedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 print:hidden">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-[#E2E8E5] bg-white" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* KPI Summary Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Budget Target Card with inline edit */}
            <div className="rounded-xl border border-[#E2E8E5] bg-white p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">Monthly budget</p>
                {!editingBudget && (
                  <button
                    type="button"
                    onClick={() => {
                      setBudgetDraft(String(data.budgetInr));
                      setEditingBudget(true);
                    }}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 print:hidden"
                    aria-label="Edit monthly budget"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                )}
              </div>

              {editingBudget ? (
                <form onSubmit={handleSaveBudget} className="mt-2 flex items-center gap-1.5 print:hidden">
                  <input
                    type="number"
                    min="500"
                    step="100"
                    required
                    value={budgetDraft}
                    onChange={(e) => setBudgetDraft(e.target.value)}
                    className="w-full rounded-md border border-[#E2E8E5] px-2 py-1 font-mono text-sm tabular-nums focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingBudget}
                    className="rounded-md bg-emerald-600 p-1.5 text-white hover:bg-emerald-700 disabled:opacity-60"
                    aria-label="Save budget"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBudget(false)}
                    className="rounded-md border border-[#E2E8E5] p-1.5 text-slate-600 hover:bg-slate-50"
                    aria-label="Cancel edit"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {formatInr(data.budgetInr)}
                </p>
              )}
              <p className={`mt-1 text-xs font-medium ${statusTone}`}>
                {statusText} · {data.utilizationPct}% used
              </p>
            </div>

            {/* Actual Spend */}
            <div className="rounded-xl border border-[#E2E8E5] bg-white p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">Actual spend ({data.monthLabel})</p>
                <IndianRupee className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatInr(data.spendInr)}
              </p>
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                {data.prevMonthDeltaPct !== null ? (
                  <>
                    {data.prevMonthDeltaPct > 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    )}
                    <span>
                      {data.prevMonthDeltaPct > 0 ? '+' : ''}
                      {data.prevMonthDeltaPct}% vs last month
                    </span>
                  </>
                ) : (
                  <span>
                    {data.purchaseCount} purchase{data.purchaseCount === 1 ? '' : 's'} logged
                  </span>
                )}
              </p>
            </div>

            {/* Remaining / Over Budget */}
            <div className="rounded-xl border border-[#E2E8E5] bg-white p-5">
              <p className="text-xs font-medium text-slate-500">
                {data.remainingInr >= 0 ? 'Remaining budget' : 'Over budget by'}
              </p>
              <p
                className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
                  data.remainingInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatInr(Math.abs(data.remainingInr))}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.isCurrentMonth
                  ? `Projected month-end: ${formatInr(data.projectedMonthEndInr)}`
                  : `Avg purchase: ${formatInr(data.avgPurchaseInr)}`}
              </p>
            </div>

            {/* Waste Cost */}
            <div className="rounded-xl border border-[#E2E8E5] bg-white p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">Waste cost</p>
                {data.wastedInr > 0 && (
                  <AlertTriangle className="h-4 w-4 text-red-600" aria-hidden="true" />
                )}
              </div>
              <p
                className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
                  data.wastedInr > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {formatInr(data.wastedInr)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.wastedKg.toFixed(2)} kg · {data.wasteShareOfSpendPct}% of spend
              </p>
            </div>
          </div>

          {/* Budget Utilization Progress */}
          <section className="rounded-xl border border-[#E2E8E5] bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Monthly budget pace</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {data.isCurrentMonth
                    ? `Day ${data.daysElapsed} of ${data.daysInMonth} (${Math.round((data.daysElapsed / data.daysInMonth) * 100)}% of month elapsed)`
                    : `Final summary for ${data.monthLabel}`}
                </p>
              </div>
              <p className="font-mono text-xs font-medium text-slate-700 tabular-nums">
                {formatInr(data.spendInr)} / {formatInr(data.budgetInr)}
              </p>
            </div>

            <div className="relative mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${progressColor}`}
                style={{ width: `${Math.min(100, Math.max(0, data.utilizationPct))}%` }}
              />
              {data.isCurrentMonth && (
                <div
                  className="absolute inset-y-0 w-0.5 bg-slate-700/70"
                  style={{ left: `${Math.min(100, (data.daysElapsed / data.daysInMonth) * 100)}%` }}
                  title={`Today's pace marker (${Math.round((data.daysElapsed / data.daysInMonth) * 100)}%)`}
                />
              )}
            </div>
            {data.isCurrentMonth && data.projectedMonthEndInr > data.budgetInr && (
              <p className="mt-2.5 text-xs font-medium text-amber-700">
                At the current pace, spending is projected to reach {formatInr(data.projectedMonthEndInr)} — about{' '}
                {formatInr(data.projectedMonthEndInr - data.budgetInr)} above your target.
              </p>
            )}
          </section>

          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* 6-Month Spend vs Budget vs Waste */}
            <section className="rounded-xl border border-[#E2E8E5] bg-white p-5 print:break-inside-avoid">
              <h2 className="text-base font-semibold text-slate-900">6-month spend vs budget (₹)</h2>
              <p className="mt-0.5 text-xs text-slate-500">Dashed line shows your monthly budget target</p>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthlyHistory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" />
                    <XAxis dataKey="monthLabel" tick={{ fontSize: 12, fill: '#52605B' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#52605B' }} />
                    <Tooltip formatter={(val: unknown) => formatInr(Number(val))} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {data.budgetInr > 0 && (
                      <ReferenceLine
                        y={data.budgetInr}
                        stroke="#0F172A"
                        strokeDasharray="4 4"
                        label={{ value: 'Budget', position: 'insideTopRight', fontSize: 11, fill: '#334155' }}
                      />
                    )}
                    <Bar dataKey="spendInr" name="Spend (₹)" radius={[4, 4, 0, 0]}>
                      {data.monthlyHistory.map((entry) => (
                        <Cell
                          key={entry.monthKey}
                          fill={entry.overBudget ? '#DC2626' : '#059669'}
                        />
                      ))}
                    </Bar>
                    <Bar dataKey="wastedInr" name="Waste cost (₹)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Category Spend vs Waste */}
            <section className="rounded-xl border border-[#E2E8E5] bg-white p-5 print:break-inside-avoid">
              <h2 className="text-base font-semibold text-slate-900">Spending by category ({data.monthLabel})</h2>
              <p className="mt-0.5 text-xs text-slate-500">Purchased INR amount vs value lost to waste</p>
              {data.categoryBreakdown.length === 0 ? (
                <div className="flex h-64 items-center justify-center text-xs text-slate-500">
                  No purchases or waste recorded in {data.monthLabel}.
                </div>
              ) : (
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.categoryBreakdown.slice(0, 7)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" />
                      <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#52605B' }} interval={0} angle={-18} textAnchor="end" height={52} />
                      <YAxis tick={{ fontSize: 12, fill: '#52605B' }} />
                      <Tooltip formatter={(val: unknown) => formatInr(Number(val))} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="spendInr" name="Spend (₹)" fill="#059669" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="wastedInr" name="Wasted (₹)" fill="#DC2626" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {/* Top Waste-Cost Items */}
          <section className="rounded-xl border border-[#E2E8E5] bg-white p-5 print:break-inside-avoid">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Top waste-cost items</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Items costing your household the most in {data.monthLabel}
                </p>
              </div>
              {data.wastedInr > 0 && (
                <span className="font-mono text-xs font-semibold text-red-700 tabular-nums">
                  Total lost: {formatInr(data.wastedInr)}
                </span>
              )}
            </div>

            {data.topWasteCostItems.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No food waste recorded in {data.monthLabel}. Every rupee spent stayed on the plate.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8E5] text-xs font-medium text-slate-500">
                      <th className="py-2 pr-4">Item</th>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4">Top reason</th>
                      <th className="py-2 pr-4 text-right">Wasted (kg)</th>
                      <th className="py-2 pr-4 text-right">Cost lost</th>
                      <th className="py-2 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8E5]">
                    {data.topWasteCostItems.map((item) => (
                      <tr key={`${item.itemName}-${item.category}`}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">{item.itemName}</td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">{item.category}</td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">{item.topReason}</td>
                        <td className="py-2.5 pr-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                          {item.wastedKg.toFixed(2)}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-xs font-semibold text-red-700 tabular-nums">
                          {formatInr(item.wastedInr)}
                        </td>
                        <td className="py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {item.shareOfWastePct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Monthly Purchases & Receipts Table */}
          <section className="rounded-xl border border-[#E2E8E5] bg-white p-5 print:break-inside-avoid">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Purchases &amp; receipt items ({filteredPurchases.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Every pantry addition and scanned receipt dated in {data.monthLabel}
                </p>
              </div>
              <div className="relative w-full sm:w-60 print:hidden">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter purchases…"
                  className="w-full rounded-lg border border-[#E2E8E5] py-1.5 pl-8 pr-3 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {filteredPurchases.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                {data.purchases.length === 0
                  ? `No pantry purchases logged in ${data.monthLabel}. Add items or scan a receipt on the Pantry page to start tracking spend.`
                  : 'No purchases match your filter.'}
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8E5] text-xs font-medium text-slate-500">
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Item</th>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4">Quantity</th>
                      <th className="py-2 pr-4">Location</th>
                      <th className="py-2 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8E5]">
                    {filteredPurchases.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-600 tabular-nums">
                          {p.purchaseDate}
                        </td>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">{p.name}</td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">{p.category}</td>
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-700 tabular-nums">
                          {p.quantity} {p.unit}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">{p.storageLocation}</td>
                        <td className="py-2.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {formatInr(p.purchasePriceInr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-[#E2E8E5] text-xs font-semibold text-slate-900">
                      <td colSpan={5} className="py-2.5 pr-4 text-right">
                        Total shown
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums">
                        {formatInr(filteredPurchases.reduce((acc, p) => acc + p.purchasePriceInr, 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

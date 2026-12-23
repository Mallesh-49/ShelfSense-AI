import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Link } from 'react-router-dom';
import { Award, ChefHat, Leaf, Package, ShieldCheck, ShoppingBag, Sparkles, Wallet } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatInr } from '../lib/formatters.ts';

const PIE_COLORS = ['#059669', '#0D9488', '#3B82F6', '#D97706', '#64748B', '#DC2626', '#6366F1', '#84CC16'];

interface TrendPoint {
  month: string;
  consumedKg: number;
  wastedKg: number;
  spendInr: number;
  wastedInr: number;
}

interface CategoryPoint {
  category: string;
  count: number;
  valueInr: number;
}

interface BadgeItem {
  id: number;
  code: string;
  title: string;
  description: string;
  iconKey: string;
  category: string;
  threshold: number;
  current: number;
  unit: string;
  progressPct: number;
  unlocked: boolean;
}

function BadgeIcon({ iconKey }: { iconKey: string }) {
  switch (iconKey) {
    case 'shield':
      return <ShieldCheck className="h-5 w-5" />;
    case 'bag':
      return <ShoppingBag className="h-5 w-5" />;
    case 'leaf':
      return <Leaf className="h-5 w-5" />;
    case 'sparkles':
      return <Sparkles className="h-5 w-5" />;
    case 'package':
      return <Package className="h-5 w-5" />;
    case 'chef':
      return <ChefHat className="h-5 w-5" />;
    default:
      return <Award className="h-5 w-5" />;
  }
}

export function AnalyticsPage() {
  const [trends, setTrends] = useState<TrendPoint[]>([]);
  const [topWasted, setTopWasted] = useState<Array<{ itemName: string; wastedKg: number; wastedInr: number }>>([]);
  const [categories, setCategories] = useState<CategoryPoint[]>([]);
  const [achievements, setAchievements] = useState<{
    sustainabilityScore: number;
    wasteRatePct: number;
    unlockedCount: number;
    totalBadges: number;
    badges: BadgeItem[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const [tRes, cRes, aRes] = await Promise.all([
          authFetch('/api/analytics/waste-trends'),
          authFetch('/api/analytics/category-distribution'),
          authFetch('/api/achievements/progress'),
        ]);
        if (tRes.ok) {
          const td = await tRes.json();
          setTrends(td.trends ?? []);
          setTopWasted(td.topWasted ?? []);
        }
        if (cRes.ok) {
          setCategories((await cRes.json()).distribution ?? []);
        }
        if (aRes.ok) {
          setAchievements(await aRes.json());
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-72 animate-pulse rounded-xl border border-[#E2E8E5] bg-white" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Analytics &amp; Sustainability</h1>
          <p className="mt-1 text-sm text-slate-600">
            Visual trends and real achievement badges computed strictly from your PostgreSQL records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/budget"
            className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8E5] bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Wallet className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Monthly budget &amp; exports</span>
          </Link>
          {achievements && (
            <div className="rounded-xl border border-[#E2E8E5] bg-white px-5 py-3">
              <p className="text-xs text-slate-500">Sustainability score</p>
              <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                {achievements.sustainabilityScore}/100
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Monthly Waste Trends Line Chart */}
        <section className="rounded-xl border border-[#E2E8E5] bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Monthly food waste trend (kg)</h2>
          <p className="mt-0.5 text-xs text-slate-500">Target is to slope downward month over month</p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#52605B' }} />
                <YAxis tick={{ fontSize: 12, fill: '#52605B' }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="wastedKg"
                  name="Wasted (kg)"
                  stroke="#DC2626"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Consumption vs Waste Bar Chart */}
        <section className="rounded-xl border border-[#E2E8E5] bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Consumed vs wasted (kg)</h2>
          <p className="mt-0.5 text-xs text-slate-500">Monthly kitchen utilization comparison</p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#52605B' }} />
                <YAxis tick={{ fontSize: 12, fill: '#52605B' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="consumedKg" name="Consumed (kg)" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="wastedKg" name="Wasted (kg)" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Category Distribution Pie Chart */}
        <section className="rounded-xl border border-[#E2E8E5] bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Pantry inventory by category</h2>
          <p className="mt-0.5 text-xs text-slate-500">Current distribution across Indian grocery groups</p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categories}
                  dataKey="count"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={88}
                  paddingAngle={2}
                >
                  {categories.map((entry, idx) => (
                    <Cell key={entry.category} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Grocery Spending Trends Area Chart */}
        <section className="rounded-xl border border-[#E2E8E5] bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Monthly grocery value (₹)</h2>
          <p className="mt-0.5 text-xs text-slate-500">Total food value tracked vs value lost to waste</p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#52605B' }} />
                <YAxis tick={{ fontSize: 12, fill: '#52605B' }} />
                <Tooltip formatter={(val: unknown) => formatInr(Number(val))} />
                <Area
                  type="monotone"
                  dataKey="spendInr"
                  name="Total tracked (₹)"
                  stroke="#059669"
                  fill="#D1FAE5"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="wastedInr"
                  name="Wasted (₹)"
                  stroke="#DC2626"
                  fill="#FEE2E2"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Top Wasted Ingredients */}
      <section className="rounded-xl border border-[#E2E8E5] bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">Most frequently wasted ingredients</h2>
        {topWasted.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No wasted items recorded yet — great job.</p>
        ) : (
          <ul className="mt-4 divide-y divide-[#E2E8E5]">
            {topWasted.map((item) => (
              <li key={item.itemName} className="flex items-center justify-between py-2.5 text-sm">
                <span className="font-medium text-slate-800">{item.itemName}</span>
                <div className="flex items-center gap-6 font-mono text-xs tabular-nums">
                  <span className="text-red-700">{item.wastedKg} kg</span>
                  <span className="text-slate-600">{formatInr(item.wastedInr)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Achievements / Gamification */}
      {achievements && (
        <section>
          <div className="mb-4 flex items-baseline justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Sustainability badges</h2>
              <p className="text-xs text-slate-500">
                {achievements.unlockedCount} of {achievements.totalBadges} unlocked from real household activity
              </p>
            </div>
            <p className="font-mono text-xs text-slate-600 tabular-nums">
              Waste rate: {achievements.wasteRatePct}%
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {achievements.badges.map((badge) => (
              <div
                key={badge.id}
                className={`rounded-xl border p-5 ${
                  badge.unlocked
                    ? 'border-emerald-300 bg-white'
                    : 'border-[#E2E8E5] bg-[#F8FAF9]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`rounded-lg p-2 ${
                      badge.unlocked
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    <BadgeIcon iconKey={badge.iconKey} />
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      badge.unlocked ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {badge.unlocked ? 'Unlocked' : 'In progress'}
                  </span>
                </div>
                <h3 className="mt-3 text-base font-semibold text-slate-900">{badge.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{badge.description}</p>
                <div className="mt-4">
                  <div className="flex justify-between text-[11px] font-mono text-slate-600 tabular-nums">
                    <span>
                      {badge.current} / {badge.threshold} {badge.unit}
                    </span>
                    <span>{badge.progressPct}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full ${
                        badge.unlocked ? 'bg-emerald-600' : 'bg-slate-500'
                      }`}
                      style={{ width: `${badge.progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

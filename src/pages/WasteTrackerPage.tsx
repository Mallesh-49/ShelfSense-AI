import { useEffect, useState, type FormEvent } from 'react';
import { authFetch } from '../lib/firebase.ts';
import { useHouseholdSync } from '../hooks/useHouseholdSync.ts';
import { formatDateShort, formatInr, getTodayInputDate } from '../lib/formatters.ts';
import {
  PANTRY_CATEGORIES,
  PANTRY_UNITS,
  WASTE_REASONS,
  type PantryItemDTO,
} from '../shared/constants.ts';

interface ConsumptionRecord {
  id: number;
  itemName: string;
  category: string;
  recordType: 'consumed' | 'wasted';
  quantity: number;
  unit: string;
  weightKgEquivalent: number;
  estimatedValueInr: number;
  reason: string | null;
  recordDate: string;
  notes: string | null;
}

interface Summary {
  totalPurchasedKg: number;
  totalConsumedKg: number;
  totalWastedKg: number;
  monthWasteKg: number;
  moneySavedInr: number;
  moneyWastedInr: number;
  wasteReductionPct: number;
}

export function WasteTrackerPage() {
  const [records, setRecords] = useState<ConsumptionRecord[]>([]);
  const [pantry, setPantry] = useState<PantryItemDTO[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'consumed' | 'wasted'>('all');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedPantryId, setSelectedPantryId] = useState('');
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('Vegetables');
  const [recordType, setRecordType] = useState<'consumed' | 'wasted'>('consumed');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('kg');
  const [valueInr, setValueInr] = useState('60');
  const [reason, setReason] = useState<string>(WASTE_REASONS[0]);
  const [recordDate, setRecordDate] = useState(getTodayInputDate());
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    try {
      const [recRes, sumRes, panRes] = await Promise.all([
        authFetch(`/api/consumption?type=${typeFilter}`),
        authFetch('/api/consumption/summary'),
        authFetch('/api/items'),
      ]);
      if (recRes.ok) setRecords((await recRes.json()).records ?? []);
      if (sumRes.ok) setSummary(await sumRes.json());
      if (panRes.ok) setPantry((await panRes.json()).items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load logs.');
    }
  };

  useEffect(() => {
    loadData();
  }, [typeFilter]);

  useHouseholdSync(['waste', 'pantry', 'household'], () => {
    void loadData();
  });

  const handleSelectPantryItem = (id: string) => {
    setSelectedPantryId(id);
    const match = pantry.find((p) => String(p.id) === id);
    if (match) {
      setItemName(match.name);
      setCategory(match.category);
      setQuantity(String(match.quantity));
      setUnit(match.unit);
      setValueInr(String(match.purchasePriceInr));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setError(null);
      const res = await authFetch('/api/consumption', {
        method: 'POST',
        body: JSON.stringify({
          pantryItemId: selectedPantryId ? Number(selectedPantryId) : null,
          itemName: itemName.trim(),
          category,
          recordType,
          quantity: Number(quantity),
          unit,
          estimatedValueInr: Number(valueInr),
          reason: recordType === 'wasted' ? reason : null,
          recordDate,
          deductFromPantry: Boolean(selectedPantryId),
        }),
      });
      if (!res.ok) throw new Error('Could not save record.');
      setFeedback(`Logged ${itemName} as ${recordType}.`);
      setSelectedPantryId('');
      setItemName('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Consumption &amp; Waste Tracker</h1>
        <p className="mt-1 text-sm text-slate-600">
          Every portion is recorded once as either consumed or wasted so totals never double count.
        </p>
      </div>

      {/* Metrics Strip */}
      {summary && (
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
            <p className="text-xs text-slate-500">Total tracked food</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {summary.totalPurchasedKg} kg
            </p>
          </div>
          <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
            <p className="text-xs text-slate-500">Consumed</p>
            <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
              {summary.totalConsumedKg} kg
            </p>
          </div>
          <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
            <p className="text-xs text-slate-500">Wasted</p>
            <p className="mt-1 font-mono text-xl font-semibold text-red-700 tabular-nums">
              {summary.totalWastedKg} kg
            </p>
          </div>
          <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
            <p className="text-xs text-slate-500">Estimated saved</p>
            <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
              {formatInr(summary.moneySavedInr)}
            </p>
          </div>
          <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
            <p className="text-xs text-slate-500">Utilization rate</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {summary.wasteReductionPct}%
            </p>
          </div>
        </section>
      )}

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {/* Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[#E2E8E5] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8E5] pb-3">
          <h2 className="text-base font-semibold text-slate-900">Record food entry</h2>
          <div className="flex gap-1 rounded-lg bg-[#F8FAF9] p-1">
            {(['consumed', 'wasted'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setRecordType(t)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                  recordType === t
                    ? t === 'consumed'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-red-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Link pantry item (auto-deducts stock)
            </label>
            <select
              value={selectedPantryId}
              onChange={(e) => handleSelectPantryItem(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">Manual entry (not linked)</option>
              {pantry.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name} ({p.quantity} {p.unit} available)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Item name</label>
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Tomatoes"
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              {PANTRY_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-slate-700">Quantity</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="w-28">
              <label className="mb-1 block text-xs font-medium text-slate-700">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8E5] px-2 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {PANTRY_UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Estimated value (₹)</label>
            <input
              type="number"
              min="0"
              value={valueInr}
              onChange={(e) => setValueInr(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Date</label>
            <input
              type="date"
              required
              value={recordDate}
              onChange={(e) => setRecordDate(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {recordType === 'wasted' ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Reason for waste</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {WASTE_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-end">
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting ? 'Saving…' : 'Log consumed'}
              </button>
            </div>
          )}
        </div>

        {recordType === 'wasted' && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-red-600 px-5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {submitting ? 'Saving…' : 'Log wasted food'}
            </button>
          </div>
        )}
      </form>

      {/* History Table */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8E5] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8E5] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">History</h2>
          <div className="flex gap-1">
            {(['all', 'consumed', 'wasted'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  typeFilter === t ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2E8E5] bg-[#F8FAF9] text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">Date</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Value</th>
                <th className="px-5 py-3">Reason / Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E5]">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">
                    {formatDateShort(r.recordDate)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{r.itemName}</p>
                    <p className="text-xs text-slate-500">{r.category}</p>
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold capitalize">
                    <span className={r.recordType === 'consumed' ? 'text-emerald-700' : 'text-red-700'}>
                      {r.recordType}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                    {r.quantity} {r.unit}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                    {formatInr(r.estimatedValueInr)}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {r.reason || r.notes || '—'}
                  </td>
                </tr>
              ))}
              {records.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-500">
                    No records found for this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

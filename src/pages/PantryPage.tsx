import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2, Wand2, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  addDaysInputDate,
  formatDateShort,
  formatInr,
  getStatusLabel,
  getStatusTextClass,
  getTodayInputDate,
} from '../lib/formatters.ts';
import {
  PANTRY_CATEGORIES,
  PANTRY_UNITS,
  STORAGE_LOCATIONS,
  type PantryItemDTO,
} from '../shared/constants.ts';

const STATUS_TABS = [
  { id: 'all', label: 'All items' },
  { id: 'expired', label: 'Expired' },
  { id: 'urgent', label: 'Urgent' },
  { id: 'expiring_soon', label: 'Expiring soon' },
  { id: 'fresh', label: 'Fresh' },
];

interface ItemFormState {
  name: string;
  category: string;
  quantity: string;
  unit: string;
  purchasePriceInr: string;
  purchaseDate: string;
  expirationDate: string;
  storageLocation: string;
  notes: string;
}

const DEFAULT_FORM: ItemFormState = {
  name: '',
  category: 'Vegetables',
  quantity: '1',
  unit: 'kg',
  purchasePriceInr: '60',
  purchaseDate: getTodayInputDate(),
  expirationDate: addDaysInputDate(5),
  storageLocation: 'Refrigerator',
  notes: '',
};

export function PantryPage() {
  const [items, setItems] = useState<PantryItemDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('expirationDate');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PantryItemDTO | null>(null);
  const [form, setForm] = useState<ItemFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [nlText, setNlText] = useState('');
  const [nlLoading, setNlLoading] = useState(false);

  const loadItems = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (category !== 'All') params.set('category', category);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      params.set('sortBy', sortBy);

      const res = await authFetch(`/api/items?${params.toString()}`);
      if (!res.ok) throw new Error('Could not load pantry items.');
      const data = await res.json();
      setItems(data.items ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [search, category, statusFilter, sortBy]);

  useEffect(() => {
    const timer = setTimeout(loadItems, 180);
    return () => clearTimeout(timer);
  }, [loadItems]);

  const openAdd = () => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      ...DEFAULT_FORM,
      purchaseDate: getTodayInputDate(),
      expirationDate: addDaysInputDate(5),
    });
    setModalOpen(true);
  };

  const openEdit = (item: PantryItemDTO) => {
    setEditingItem(item);
    setFormError(null);
    setForm({
      name: item.name,
      category: item.category,
      quantity: String(item.quantity),
      unit: item.unit,
      purchasePriceInr: String(item.purchasePriceInr),
      purchaseDate: item.purchaseDate,
      expirationDate: item.expirationDate,
      storageLocation: item.storageLocation,
      notes: item.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setFormError(null);
      setError(null);
      const payload = {
        ...form,
        name: form.name.trim(),
        quantity: Number(form.quantity),
        purchasePriceInr: form.purchasePriceInr.trim() === '' ? 0 : Number(form.purchasePriceInr),
        purchaseDate: form.purchaseDate || getTodayInputDate(),
        notes: form.notes.trim() || null,
      };
      const url = editingItem ? `/api/items/${editingItem.id}` : '/api/items';
      const method = editingItem ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not save grocery item.');
      }
      setModalOpen(false);
      setFeedback(editingItem ? `Updated ${payload.name}.` : `Added ${payload.name} to your pantry.`);
      await loadItems();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: PantryItemDTO) => {
    try {
      const res = await authFetch(`/api/items/${item.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete item.');
      setFeedback(`Removed ${item.name}.`);
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleQuickLog = async (item: PantryItemDTO, type: 'consumed' | 'wasted') => {
    try {
      const res = await authFetch('/api/consumption', {
        method: 'POST',
        body: JSON.stringify({
          pantryItemId: item.id,
          itemName: item.name,
          category: item.category,
          recordType: type,
          quantity: item.quantity,
          unit: item.unit,
          estimatedValueInr: item.purchasePriceInr,
          reason: type === 'wasted' ? 'Expired before use' : null,
          recordDate: getTodayInputDate(),
          notes: type === 'consumed' ? 'Quick-logged from pantry' : 'Quick-logged as wasted',
          deductFromPantry: true,
        }),
      });
      if (!res.ok) throw new Error('Could not log usage.');
      setFeedback(
        type === 'consumed'
          ? `Marked ${item.name} as consumed and updated pantry stock.`
          : `Logged ${item.name} as wasted.`,
      );
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update item.');
    }
  };

  const handleNaturalLanguageAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!nlText.trim()) return;
    try {
      setNlLoading(true);
      setError(null);
      const parseRes = await authFetch('/api/ai/parse-groceries', {
        method: 'POST',
        body: JSON.stringify({ text: nlText.trim() }),
      });
      if (!parseRes.ok) throw new Error('Could not parse grocery text.');
      const parsed = await parseRes.json();
      const entries = Array.isArray(parsed.items) ? parsed.items : [];
      let addedCount = 0;
      let firstFailure: string | null = null;
      for (const entry of entries) {
        const saveRes = await authFetch('/api/items', {
          method: 'POST',
          body: JSON.stringify(entry),
        });
        if (saveRes.ok) {
          addedCount += 1;
        } else if (!firstFailure) {
          const body = await saveRes.json().catch(() => ({}));
          firstFailure = body.error || 'Could not add one or more parsed items.';
        }
      }
      setNlText('');
      if (addedCount > 0) {
        setFeedback(`Added ${addedCount} item${addedCount === 1 ? '' : 's'} from your note.`);
      }
      if (firstFailure) {
        setError(firstFailure);
      }
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quick add failed.');
    } finally {
      setNlLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">My Pantry</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track quantities, storage locations, purchase prices, and expiration status.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add grocery item</span>
        </button>
      </div>

      {/* Natural Language Quick Add */}
      <form
        onSubmit={handleNaturalLanguageAdd}
        className="flex flex-col gap-3 rounded-xl border border-[#E2E8E5] bg-white p-4 sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-3 min-w-0">
          <Wand2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <input
            type="text"
            value={nlText}
            onChange={(e) => setNlText(e.target.value)}
            placeholder='Quick add by sentence: "Bought 2 kg onions for ₹90 and 1 litre milk"'
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={nlLoading || !nlText.trim()}
          className="rounded-lg border border-[#E2E8E5] bg-[#F8FAF9] px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {nlLoading ? 'Adding…' : 'Parse & add'}
        </button>
      </form>

      {feedback && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss message">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E2E8E5] bg-white p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items, categories, or locations"
              className="w-full rounded-lg border border-[#E2E8E5] bg-[#F8FAF9] py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by category"
              className="rounded-lg border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none"
            >
              <option value="All">All categories</option>
              {PANTRY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort pantry items"
              className="rounded-lg border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none"
            >
              <option value="expirationDate">Sort: Expiring soonest</option>
              <option value="name">Sort: Name (A–Z)</option>
              <option value="price">Sort: Highest value</option>
            </select>
          </div>
        </div>

        {/* Interactive status filter segmented bar */}
        <div className="flex flex-wrap items-center gap-1 border-t border-[#E2E8E5] pt-3">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inventory Table */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8E5] bg-white">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">No matching groceries found</p>
            <p className="mt-1 text-xs text-slate-500">
              Try adjusting filters or add your first grocery item to begin tracking expiration.
            </p>
            <button
              type="button"
              onClick={openAdd}
              className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Add grocery item
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2E8E5] bg-[#F8FAF9] text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Item</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Storage</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="px-4 py-3 text-right">Value</th>
                  <th className="px-4 py-3">Expires</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E5]">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{item.name}</p>
                      {item.notes && <p className="truncate max-w-xs text-xs text-slate-500">{item.notes}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{item.category}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{item.storageLocation}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                      {formatInr(item.purchasePriceInr)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className={`text-xs ${getStatusTextClass(item.status)}`}>
                        {getStatusLabel(item.status, item.daysRemaining)}
                      </p>
                      <p className="text-[11px] text-slate-500">{formatDateShort(item.expirationDate)}</p>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleQuickLog(item, 'consumed')}
                          className="rounded-md px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                        >
                          Used
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickLog(item, 'wasted')}
                          className="rounded-md px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50"
                        >
                          Wasted
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/30"
            onClick={() => setModalOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSave}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E2E8E5] bg-white p-6"
          >
            <div className="flex items-center justify-between border-b border-[#E2E8E5] pb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingItem ? 'Edit grocery item' : 'Add grocery item'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                {formError}
              </div>
            )}

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">Item name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Fresh Spinach, Toor Dal, Curd"
                  className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {PANTRY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Storage location</label>
                <select
                  value={form.storageLocation}
                  onChange={(e) => setForm({ ...form, storageLocation: e.target.value })}
                  className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {STORAGE_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Quantity</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Unit</label>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  {PANTRY_UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Purchase price (₹)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  required
                  value={form.purchasePriceInr}
                  onChange={(e) => setForm({ ...form, purchasePriceInr: e.target.value })}
                  className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Purchase date</label>
                <input
                  type="date"
                  required
                  value={form.purchaseDate}
                  onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
                  className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">Expiration date</label>
                <input
                  type="date"
                  required
                  value={form.expirationDate}
                  onChange={(e) => setForm({ ...form, expirationDate: e.target.value })}
                  className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">Notes (optional)</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Storage tip or meal idea"
                  className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#E2E8E5] pt-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-[#E2E8E5] px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {saving ? 'Saving…' : editingItem ? 'Save changes' : 'Add item'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

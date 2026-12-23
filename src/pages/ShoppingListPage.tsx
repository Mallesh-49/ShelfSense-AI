import { useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useHouseholdSync } from '../hooks/useHouseholdSync.ts';
import { formatInr } from '../lib/formatters.ts';
import { PANTRY_CATEGORIES, PANTRY_UNITS } from '../shared/constants.ts';

interface ShoppingItem {
  id: number;
  shoppingListId: number;
  itemName: string;
  category: string;
  quantity: number;
  unit: string;
  estimatedPriceInr: number;
  isPurchased: boolean;
  alreadyInPantry: boolean;
  source: string;
  reason: string | null;
}

export function ShoppingListPage() {
  const [listId, setListId] = useState<number>(0);
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [totalInr, setTotalInr] = useState(0);
  const [pendingInr, setPendingInr] = useState(0);
  const [loading, setLoading] = useState(true);
  const [suggesting, setSuggesting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('Vegetables');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('kg');
  const [price, setPrice] = useState('50');

  const loadList = async () => {
    try {
      setLoading(true);
      const res = await authFetch('/api/shopping-lists');
      if (!res.ok) throw new Error('Could not load shopping list.');
      const data = await res.json();
      setListId(data.list?.id ?? 0);
      setItems(data.items ?? []);
      setTotalInr(data.totalEstimatedInr ?? 0);
      setPendingInr(data.pendingEstimatedInr ?? 0);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList();
  }, []);

  useHouseholdSync(['shopping', 'pantry', 'household'], () => {
    void loadList();
  });

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    try {
      const res = await authFetch(`/api/shopping-lists/${listId}/items`, {
        method: 'POST',
        body: JSON.stringify({
          itemName: itemName.trim(),
          category,
          quantity: Number(quantity) || 1,
          unit,
          estimatedPriceInr: Number(price) || 0,
          source: 'manual',
        }),
      });
      if (!res.ok) throw new Error('Could not add shopping item.');
      setItemName('');
      setFeedback('Item added to your shopping list.');
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Add failed.');
    }
  };

  const handleToggle = async (item: ShoppingItem) => {
    const res = await authFetch(`/api/shopping-lists/items/${item.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isPurchased: !item.isPurchased }),
    });
    if (res.ok) await loadList();
  };

  const handleDelete = async (id: number) => {
    const res = await authFetch(`/api/shopping-lists/items/${id}`, { method: 'DELETE' });
    if (res.ok) await loadList();
  };

  const handleAiSuggest = async () => {
    try {
      setSuggesting(true);
      setError(null);
      const res = await authFetch('/api/shopping-lists/ai-suggest', { method: 'POST' });
      if (!res.ok) throw new Error('Could not generate suggestions.');
      const data = await res.json();
      setFeedback(
        data.addedCount > 0
          ? `Added ${data.addedCount} smart staple suggestion${data.addedCount === 1 ? '' : 's'} not already in your pantry.`
          : 'Your list already covers all suggested household staples.',
      );
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suggestion failed.');
    } finally {
      setSuggesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Smart Shopping List</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track estimated grocery costs in INR and catch duplicate purchases already in your pantry.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAiSuggest}
          disabled={suggesting}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{suggesting ? 'Checking pantry…' : 'Suggest missing staples'}</span>
        </button>
      </div>

      {/* Spending Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Items on list</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {items.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Estimated remaining spend</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatInr(pendingInr)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total list estimate</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatInr(totalInr)}
          </p>
        </div>
      </div>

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

      {/* Manual Add Form */}
      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8E5] bg-white p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <input
          type="text"
          required
          value={itemName}
          onChange={(e) => setItemName(e.target.value)}
          placeholder="Add item (e.g. Green Chillies)"
          className="lg:col-span-2 rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-[#E2E8E5] px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
        >
          {PANTRY_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <div className="flex gap-2">
          <input
            type="number"
            min="0.1"
            step="0.1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="w-20 rounded-lg border border-[#E2E8E5] px-2.5 py-2 text-xs font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
          />
          <select
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            className="flex-1 rounded-lg border border-[#E2E8E5] px-2 py-2 text-xs focus:border-emerald-500 focus:outline-none"
          >
            {PANTRY_UNITS.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </div>
        <input
          type="number"
          min="0"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Est. ₹"
          className="rounded-lg border border-[#E2E8E5] px-3 py-2 text-xs font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add</span>
        </button>
      </form>

      {/* Checklist */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8E5] bg-white">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Your shopping list is empty. Add items above or let the planner suggest weekly Indian staples.
          </div>
        ) : (
          <ul className="divide-y divide-[#E2E8E5]">
            {items.map((item) => (
              <li
                key={item.id}
                className={`flex items-center justify-between gap-4 px-5 py-3.5 transition-colors ${
                  item.isPurchased ? 'bg-slate-50/70' : 'bg-white'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleToggle(item)}
                    aria-label={item.isPurchased ? `Unmark ${item.itemName}` : `Mark ${item.itemName} purchased`}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                      item.isPurchased
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white hover:border-emerald-500'
                    }`}
                  >
                    {item.isPurchased && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium ${
                        item.isPurchased ? 'line-through text-slate-400' : 'text-slate-900'
                      }`}
                    >
                      {item.itemName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {item.category}
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{item.quantity} {item.unit}</span>
                      {item.reason && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{item.reason}</span>
                        </>
                      )}
                      {item.alreadyInPantry && !item.isPurchased && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-medium text-amber-700">Already in pantry</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <span className="font-mono text-sm font-medium text-slate-800 tabular-nums">
                    {formatInr(item.estimatedPriceInr)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label={`Remove ${item.itemName}`}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

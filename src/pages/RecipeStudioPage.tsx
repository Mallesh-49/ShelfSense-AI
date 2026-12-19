import { useEffect, useState, type FormEvent } from 'react';
import { Check, ChefHat, Clock, MessageSquare, ShoppingBasket, Users } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { formatInr } from '../lib/formatters.ts';
import {
  DIETARY_PREFERENCES,
  INDIAN_CUISINES,
  type PantryItemDTO,
  type RecipeDTO,
} from '../shared/constants.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';

export function RecipeStudioPage() {
  const { profile } = useAuth();
  const [pantry, setPantry] = useState<PantryItemDTO[]>([]);
  const [recipes, setRecipes] = useState<RecipeDTO[]>([]);
  const [selectedNames, setSelectedNames] = useState<string[]>([]);
  const [activeRecipe, setActiveRecipe] = useState<RecipeDTO | null>(null);

  const [cuisine, setCuisine] = useState(profile?.preferredCuisine || 'South Indian');
  const [diet, setDiet] = useState(profile?.dietaryPreference || 'Vegetarian');
  const [maxPrep, setMaxPrep] = useState('35');
  const [maxBudget, setMaxBudget] = useState('180');
  const [onlyExpiring, setOnlyExpiring] = useState(true);
  const [customPrompt, setCustomPrompt] = useState('');

  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [qaAnswer, setQaAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const loadData = async () => {
    try {
      const [pRes, rRes] = await Promise.all([
        authFetch('/api/items'),
        authFetch('/api/recipes/suggest'),
      ]);
      if (pRes.ok) {
        const pd = await pRes.json();
        setPantry(pd.items ?? []);
      }
      if (rRes.ok) {
        const rd = await rRes.json();
        const saved: RecipeDTO[] = rd.saved ?? [];
        setRecipes(saved);
        if (saved.length > 0 && !activeRecipe) {
          setActiveRecipe(saved[0]);
        }
      }
    } catch (err) {
      console.error('Failed to load Recipe Studio data:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleIngredient = (name: string) => {
    setSelectedNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setGenerating(true);
      setError(null);
      setNotice(null);
      const res = await authFetch('/api/recipes/ai-generate', {
        method: 'POST',
        body: JSON.stringify({
          selectedIngredientNames: selectedNames,
          cuisine,
          dietaryPreference: diet,
          maxPrepMinutes: Number(maxPrep),
          maxBudgetInr: Number(maxBudget),
          onlyExpiring,
          customPrompt: customPrompt.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not generate recipes.');
      }
      const data = await res.json();
      const generated: RecipeDTO[] = data.recipes ?? [];
      if (data.notice) setNotice(data.notice);
      setRecipes((prev) => [...generated, ...prev]);
      if (generated[0]) setActiveRecipe(generated[0]);
      setFeedback(`Generated ${generated.length} recipe${generated.length === 1 ? '' : 's'}. Stock is unchanged until you confirm cooking.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recipe generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleConfirmCooked = async (recipe: RecipeDTO) => {
    try {
      const res = await authFetch(`/api/recipes/${recipe.id}/confirm-cooked`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Could not deduct recipe ingredients.');
      const data = await res.json();
      setFeedback(
        `Confirmed cooking "${data.title}". Logged ${data.loggedCount} available ingredient${data.loggedCount === 1 ? '' : 's'} as consumed.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm recipe.');
    }
  };

  const handleAddMissingToShopping = async (recipe: RecipeDTO) => {
    try {
      const missing = recipe.ingredients.filter((i) => !i.isAvailable);
      if (missing.length === 0) {
        setFeedback('All ingredients for this recipe are already in your pantry.');
        return;
      }
      for (const ing of missing) {
        await authFetch('/api/shopping-lists/0/items', {
          method: 'POST',
          body: JSON.stringify({
            itemName: ing.name,
            category: 'Other',
            quantity: Number(ing.quantity) || 1,
            unit: ing.unit || 'packets',
            estimatedPriceInr: 45,
            source: 'recipe',
            reason: `Needed for ${recipe.title}`,
          }),
        });
      }
      setFeedback(`Added ${missing.length} missing ingredient${missing.length === 1 ? '' : 's'} to your Shopping List.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add missing ingredients.');
    }
  };

  const handleAskKitchen = async (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    try {
      setAsking(true);
      setError(null);
      const res = await authFetch('/api/ai/query', {
        method: 'POST',
        body: JSON.stringify({ question: question.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not answer your question right now.');
      setQaAnswer(data.answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Query failed.');
    } finally {
      setAsking(false);
    }
  };

  const expiringPantry = pantry.filter((i) => i.status === 'urgent' || i.status === 'expiring_soon');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">AI Recipe Studio</h1>
        <p className="mt-1 text-sm text-slate-600">
          Generate Indian meals prioritizing ingredients that expire soon. Quantities only change when you confirm cooking.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          {notice}
        </div>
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

      {/* Generator Controls */}
      <form
        onSubmit={handleGenerate}
        className="rounded-xl border border-[#E2E8E5] bg-white p-5 space-y-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Regional cuisine</label>
            <select
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              {INDIAN_CUISINES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Dietary preference</label>
            <select
              value={diet}
              onChange={(e) => setDiet(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              {DIETARY_PREFERENCES.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Max cook time (min)</label>
            <input
              type="number"
              min="10"
              max="120"
              value={maxPrep}
              onChange={(e) => setMaxPrep(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Budget per meal (₹)</label>
            <input
              type="number"
              min="40"
              max="1000"
              value={maxBudget}
              onChange={(e) => setMaxBudget(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Interactive ingredient selection buttons */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium text-slate-700">
              Select pantry ingredients to feature ({selectedNames.length} selected)
            </p>
            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyExpiring}
                onChange={(e) => setOnlyExpiring(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Prioritize expiring items ({expiringPantry.length})
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {pantry.slice(0, 14).map((item) => {
              const selected = selectedNames.includes(item.name);
              const urgent = item.status === 'urgent' || item.status === 'expiring_soon';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleIngredient(item.name)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : urgent
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-400'
                        : 'border-[#E2E8E5] bg-[#F8FAF9] text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {item.name}
                  {urgent && !selected ? ` (${item.daysRemaining}d)` : ''}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="Optional note: e.g. high protein dinner, kid-friendly, low oil"
            className="flex-1 rounded-lg border border-[#E2E8E5] bg-[#F8FAF9] px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <ChefHat className="h-4 w-4" aria-hidden="true" />
            <span>{generating ? 'Generating recipes…' : 'Generate Indian recipes'}</span>
          </button>
        </div>
      </form>

      {/* Recipes Grid + Detail View */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <h2 className="text-sm font-semibold text-slate-900">Saved &amp; generated recipes ({recipes.length})</h2>
          {recipes.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8E5] bg-white p-6 text-center text-sm text-slate-500">
              Generate your first recipe above to see meal ideas matched to your pantry.
            </div>
          ) : (
            <div className="space-y-3">
              {recipes.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setActiveRecipe(r)}
                  className={`flex w-full items-stretch gap-3 overflow-hidden rounded-xl border bg-white text-left transition-colors ${
                    activeRecipe?.id === r.id
                      ? 'border-emerald-600 ring-1 ring-emerald-600/20'
                      : 'border-[#E2E8E5] hover:border-slate-300'
                  }`}
                >
                  <div className="w-24 shrink-0 bg-slate-100">
                    <ResilientImage
                      src={r.imageUrl}
                      alt={r.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 py-3 pr-3">
                    <p className="text-xs text-slate-500">
                      {r.cuisine} · {r.prepTimeMinutes}m · {formatInr(r.estimatedCostInr)}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">{r.title}</p>
                    <p className="mt-1 line-clamp-1 text-xs text-emerald-700">
                      {r.expiringBenefitSummary || `${r.source === 'ai' ? 'AI generated' : 'Rule engine'}`}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Active Recipe Detail Panel */}
        <div className="lg:col-span-7">
          {activeRecipe ? (
            <article className="overflow-hidden rounded-xl border border-[#E2E8E5] bg-white">
              <div className="aspect-[16/8] w-full overflow-hidden bg-slate-100">
                <ResilientImage
                  src={activeRecipe.imageUrl}
                  alt={activeRecipe.title}
                  fallbackTitle={activeRecipe.title}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-6">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{activeRecipe.cuisine}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeRecipe.dietaryType}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeRecipe.source === 'ai' ? 'Gemini AI' : 'Rule-based fallback'}</span>
                </div>
                <h2 className="mt-1 text-2xl font-bold text-slate-900">{activeRecipe.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {activeRecipe.description}
                </p>

                <div className="mt-4 flex flex-wrap gap-6 border-y border-[#E2E8E5] py-3 text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Clock className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    {activeRecipe.prepTimeMinutes} mins
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Users className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    {activeRecipe.servings} servings
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    Est. {formatInr(activeRecipe.estimatedCostInr)}
                  </span>
                </div>

                {activeRecipe.expiringBenefitSummary && (
                  <p className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
                    Waste reduction: {activeRecipe.expiringBenefitSummary}
                  </p>
                )}

                <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Ingredients</h3>
                    <ul className="mt-3 divide-y divide-[#E2E8E5]">
                      {activeRecipe.ingredients.map((ing, i) => (
                        <li key={i} className="py-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-medium text-slate-800">
                              {ing.name}{' '}
                              <span className="font-mono text-slate-500">
                                ({ing.quantity} {ing.unit})
                              </span>
                            </span>
                            <span
                              className={`shrink-0 font-medium ${
                                ing.isAvailable ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {ing.isAvailable ? 'In pantry' : 'Missing'}
                            </span>
                          </div>
                          {!ing.isAvailable && ing.substitute && (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Substitute: {ing.substitute}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Step-by-step instructions</h3>
                    <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-700 list-decimal list-inside">
                      {activeRecipe.instructions.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#E2E8E5] pt-4">
                  <button
                    type="button"
                    onClick={() => handleConfirmCooked(activeRecipe)}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Confirm cooked &amp; deduct stock</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddMissingToShopping(activeRecipe)}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8E5] bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
                    <span>Add missing items to list</span>
                  </button>
                </div>
              </div>
            </article>
          ) : (
            <div className="rounded-xl border border-[#E2E8E5] bg-white p-10 text-center text-sm text-slate-500">
              Select a recipe on the left or generate a new one to view ingredients and instructions.
            </div>
          )}
        </div>
      </div>

      {/* Natural Language Kitchen Query */}
      <section className="rounded-xl border border-[#E2E8E5] bg-white p-5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">Ask about substitutions or storage</h2>
        </div>
        <form onSubmit={handleAskKitchen} className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. What can I substitute for paneer in Palak Paneer? How do I keep coriander fresh?"
            className="flex-1 rounded-lg border border-[#E2E8E5] bg-[#F8FAF9] px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {asking ? 'Thinking…' : 'Ask kitchen advisor'}
          </button>
        </form>
        {qaAnswer && (
          <p className="mt-4 rounded-lg bg-[#F8FAF9] p-4 text-sm leading-relaxed text-slate-700">
            {qaAnswer}
          </p>
        )}
      </section>
    </div>
  );
}

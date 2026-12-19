import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { DIETARY_PREFERENCES, INDIAN_CUISINES } from '../shared/constants.ts';

export function SettingsPage() {
  const { profile, setProfileState } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [preferredCuisine, setPreferredCuisine] = useState(profile?.preferredCuisine ?? 'South Indian');
  const [dietaryPreference, setDietaryPreference] = useState(profile?.dietaryPreference ?? 'Vegetarian');
  const [householdSize, setHouseholdSize] = useState(String(profile?.householdSize ?? 4));
  const [monthlyBudgetInr, setMonthlyBudgetInr] = useState(String(profile?.monthlyBudgetInr ?? 12000));
  const [monthlyWasteGoalKg, setMonthlyWasteGoalKg] = useState(String(profile?.monthlyWasteGoalKg ?? 2));
  const [expiryAlertDays, setExpiryAlertDays] = useState(String(profile?.expiryAlertDays ?? 5));
  const [emailNotifications, setEmailNotifications] = useState(profile?.emailNotifications ?? true);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setPreferredCuisine(profile.preferredCuisine);
      setDietaryPreference(profile.dietaryPreference);
      setHouseholdSize(String(profile.householdSize));
      setMonthlyBudgetInr(String(profile.monthlyBudgetInr));
      setMonthlyWasteGoalKg(String(profile.monthlyWasteGoalKg));
      setExpiryAlertDays(String(profile.expiryAlertDays));
      setEmailNotifications(profile.emailNotifications);
    }
  }, [profile]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setError(null);
      setFeedback(null);
      const res = await authFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName,
          preferredCuisine,
          dietaryPreference,
          householdSize: Number(householdSize),
          monthlyBudgetInr: Number(monthlyBudgetInr),
          monthlyWasteGoalKg: Number(monthlyWasteGoalKg),
          expiryAlertDays: Number(expiryAlertDays),
          emailNotifications,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not save preferences.');
      }
      const data = await res.json();
      setProfileState(data.profile);
      setFeedback('Household preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Profile &amp; Preferences</h1>
        <p className="mt-1 text-sm text-slate-600">
          Customize regional Indian cuisine, dietary rules, grocery budget, and expiration alerts.
        </p>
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

      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-xl border border-[#E2E8E5] bg-white p-6"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Display name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Account email</label>
            <input
              type="email"
              disabled
              value={profile?.email ?? ''}
              className="w-full rounded-lg border border-[#E2E8E5] bg-[#F8FAF9] px-3 py-2 text-sm text-slate-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Preferred regional cuisine</label>
            <select
              value={preferredCuisine}
              onChange={(e) => setPreferredCuisine(e.target.value)}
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
              value={dietaryPreference}
              onChange={(e) => setDietaryPreference(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              {DIETARY_PREFERENCES.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Household size</label>
            <input
              type="number"
              min="1"
              max="20"
              value={householdSize}
              onChange={(e) => setHouseholdSize(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Monthly grocery budget (₹)</label>
            <input
              type="number"
              min="500"
              step="100"
              value={monthlyBudgetInr}
              onChange={(e) => setMonthlyBudgetInr(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Monthly waste goal (kg)</label>
            <input
              type="number"
              min="0.1"
              max="50"
              step="0.1"
              value={monthlyWasteGoalKg}
              onChange={(e) => setMonthlyWasteGoalKg(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Expiration alert window (days)</label>
            <input
              type="number"
              min="1"
              max="14"
              value={expiryAlertDays}
              onChange={(e) => setExpiryAlertDays(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <label className="flex items-center gap-3 border-t border-[#E2E8E5] pt-4 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={emailNotifications}
            onChange={(e) => setEmailNotifications(e.target.checked)}
            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          <span>Enable email notification preference for upcoming expirations</span>
        </label>

        <div className="flex justify-end border-t border-[#E2E8E5] pt-4">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save preferences'}
          </button>
        </div>
      </form>
    </div>
  );
}

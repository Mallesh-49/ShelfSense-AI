import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { useHouseholdSync } from '../hooks/useHouseholdSync.ts';
import type { HouseholdDTO, HouseholdInviteDTO } from '../shared/constants.ts';

export function HouseholdPage() {
  const { profile, refreshProfile } = useAuth();
  const [household, setHousehold] = useState<HouseholdDTO | null>(null);
  const [myInvites, setMyInvites] = useState<HouseholdInviteDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [moveItemsOnJoin, setMoveItemsOnJoin] = useState(true);
  const [joining, setJoining] = useState(false);

  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);

  const loadHousehold = useCallback(async () => {
    try {
      const res = await authFetch('/api/household');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not load household.');
      }
      setHousehold(data.household);
      setMyInvites(data.myPendingInvites ?? []);
      setRenameValue(data.household?.name ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load household.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHousehold();
  }, [loadHousehold]);

  useHouseholdSync(['household'], () => {
    void loadHousehold();
    void refreshProfile();
  });

  const handleCopyCode = async () => {
    if (!household?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(household.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically — please highlight and copy the code.');
    }
  };

  const handleRename = async (e: FormEvent) => {
    e.preventDefault();
    if (renameValue.trim().length < 2) return;
    try {
      setRenaming(true);
      setError(null);
      setFeedback(null);
      const res = await authFetch('/api/household', {
        method: 'PUT',
        body: JSON.stringify({ name: renameValue.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not rename household.');
      setHousehold(data.household);
      setFeedback('Household name updated.');
      await refreshProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed.');
    } finally {
      setRenaming(false);
    }
  };

  const handleRegenerateCode = async () => {
    try {
      setRegenerating(true);
      setError(null);
      setFeedback(null);
      const res = await authFetch('/api/household/regenerate-code', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not regenerate code.');
      setHousehold((prev) => (prev ? { ...prev, inviteCode: data.inviteCode } : prev));
      setFeedback('Generated a new join code. Previous codes no longer work.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not regenerate code.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      setInviting(true);
      setError(null);
      setFeedback(null);
      const res = await authFetch('/api/household/invites', {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not send invite.');
      setInviteEmail('');
      setFeedback(
        data.emailSent
          ? `Invite emailed to ${data.invite.email}.`
          : data.emailReason || `Invite created for ${data.invite.email}. Share your join code with them.`,
      );
      await loadHousehold();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invite failed.');
    } finally {
      setInviting(false);
    }
  };

  const handleRevokeInvite = async (inviteId: number) => {
    try {
      setBusyId(inviteId);
      setError(null);
      const res = await authFetch(`/api/household/invites/${inviteId}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not revoke invite.');
      }
      setFeedback('Pending invite revoked.');
      await loadHousehold();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Revoke failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptInvite = async (inviteId: number) => {
    try {
      setBusyId(inviteId);
      setError(null);
      setFeedback(null);
      const res = await authFetch(`/api/household/invites/${inviteId}/accept`, {
        method: 'POST',
        body: JSON.stringify({ moveItems: moveItemsOnJoin }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not accept invite.');
      setFeedback('You joined the shared household.');
      await Promise.all([loadHousehold(), refreshProfile()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join household.');
    } finally {
      setBusyId(null);
    }
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    try {
      setJoining(true);
      setError(null);
      setFeedback(null);
      const res = await authFetch('/api/household/join', {
        method: 'POST',
        body: JSON.stringify({
          inviteCode: joinCode.trim().toUpperCase(),
          moveItems: moveItemsOnJoin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not join household.');
      setJoinCode('');
      setFeedback(
        data.alreadyMember
          ? 'You are already a member of that household.'
          : 'Successfully joined the shared household. Your pantry and shopping list are now synced.',
      );
      await Promise.all([loadHousehold(), refreshProfile()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Join failed.');
    } finally {
      setJoining(false);
    }
  };

  const handleRemoveMember = async (memberId: number, displayName: string) => {
    try {
      setBusyId(memberId);
      setError(null);
      setFeedback(null);
      const res = await authFetch(`/api/household/members/${memberId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not remove member.');
      setFeedback(`Removed ${displayName} from this household.`);
      await loadHousehold();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Remove failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleLeaveHousehold = async () => {
    try {
      setLeaving(true);
      setError(null);
      setFeedback(null);
      const res = await authFetch('/api/household/leave', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not leave household.');
      setFeedback('You left the shared household and now have your own personal pantry.');
      await Promise.all([loadHousehold(), refreshProfile()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Leave failed.');
    } finally {
      setLeaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E2E8E5] bg-white p-8 text-center text-sm text-slate-500">
        Loading shared household…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Shared Household</h1>
          <p className="mt-1 text-sm text-slate-600">
            Share your pantry, shopping list, waste tracker, and 2-day expiry alerts with family members in real time.
          </p>
        </div>
        {household && (
          <div className="rounded-lg border border-[#E2E8E5] bg-white px-3.5 py-2 text-right">
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Active members</div>
            <div className="font-mono text-lg font-bold tabular-nums text-emerald-700">
              {household.members.length}
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      {/* Pending invites sent to this user's email */}
      {myInvites.length > 0 && (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
            <Mail className="h-4 w-4" aria-hidden="true" />
            <span>Pending household invitations for you</span>
          </div>
          <div className="space-y-2.5">
            {myInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-white px-4 py-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{inv.householdName}</p>
                  <p className="text-xs text-slate-500">
                    Invited by {inv.invitedByName || 'a household owner'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === inv.id}
                  onClick={() => void handleAcceptInvite(inv.id)}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {busyId === inv.id ? 'Joining…' : 'Accept & join'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Household overview & owner controls */}
      {household && (
        <section className="rounded-xl border border-[#E2E8E5] bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Users className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">{household.name}</h2>
                <p className="text-xs text-slate-500">
                  Your role: <span className="font-medium text-slate-700">{household.isOwner ? 'Owner' : 'Member'}</span>
                </p>
              </div>
            </div>

            {!household.isOwner && (
              <button
                type="button"
                disabled={leaving}
                onClick={() => void handleLeaveHousehold()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{leaving ? 'Leaving…' : 'Leave household'}</span>
              </button>
            )}
          </div>

          {household.isOwner && (
            <div className="grid gap-5 border-t border-[#E2E8E5] pt-5 md:grid-cols-2">
              <form onSubmit={(e) => void handleRename(e)} className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">Household name</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    minLength={2}
                    maxLength={60}
                    className="flex-1 rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                    placeholder="e.g., Rao Family Kitchen"
                  />
                  <button
                    type="submit"
                    disabled={renaming || renameValue.trim() === household.name}
                    className="rounded-lg border border-[#E2E8E5] px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {renaming ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">Shareable join code</label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 rounded-lg border border-[#E2E8E5] bg-[#F8FAF9] px-3.5 py-2 font-mono text-sm font-bold tracking-[0.18em] text-emerald-800">
                    {household.inviteCode}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8E5] px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    title="Copy join code"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={regenerating}
                    onClick={() => void handleRegenerateCode()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8E5] p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    title="Generate a new code (invalidates old code)"
                    aria-label="Regenerate join code"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Members table */}
          <div className="border-t border-[#E2E8E5] pt-5">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Household members
            </h3>
            <div className="overflow-x-auto rounded-lg border border-[#E2E8E5]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F8FAF9] text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium">Email</th>
                    <th className="px-4 py-2.5 font-medium">Role</th>
                    {household.isOwner && <th className="px-4 py-2.5 text-right font-medium">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]">
                  {household.members.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {m.displayName}
                        {m.id === profile?.id && <span className="ml-1.5 text-xs text-slate-400">(you)</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{m.email}</td>
                      <td className="px-4 py-3 text-xs font-semibold text-emerald-700">
                        {m.role === 'OWNER' ? 'Owner' : 'Member'}
                      </td>
                      {household.isOwner && (
                        <td className="px-4 py-3 text-right">
                          {m.id !== profile?.id && (
                            <button
                              type="button"
                              disabled={busyId === m.id}
                              onClick={() => void handleRemoveMember(m.id, m.displayName)}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Remove</span>
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Invite by email (owner only) */}
          {household.isOwner && (
            <div className="border-t border-[#E2E8E5] pt-5 space-y-3">
              <form onSubmit={(e) => void handleSendInvite(e)} className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <UserPlus className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Invite family member by email</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="family.member@gmail.com"
                    className="flex-1 min-w-[220px] rounded-lg border border-[#E2E8E5] px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={inviting}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {inviting ? 'Sending…' : 'Send invite'}
                  </button>
                </div>
              </form>

              {household.pendingInvites.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Pending invites
                  </div>
                  {household.pendingInvites.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between rounded-lg border border-[#E2E8E5] bg-[#F8FAF9] px-3.5 py-2 text-xs"
                    >
                      <span className="font-medium text-slate-700">{inv.email}</span>
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => void handleRevokeInvite(inv.id)}
                        className="font-medium text-red-600 hover:underline disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Join another household */}
      <section className="rounded-xl border border-[#E2E8E5] bg-white p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">Join another household</h2>
        </div>
        <p className="text-xs text-slate-600">
          Have a join code from a family member or roommate? Enter it below to switch to their shared pantry.
        </p>

        <form onSubmit={(e) => void handleJoinByCode(e)} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="e.g., A7K9M2XP"
              maxLength={12}
              className="flex-1 min-w-[200px] rounded-lg border border-[#E2E8E5] px-3 py-2 font-mono text-sm uppercase tracking-[0.14em] focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={joining}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {joining ? 'Joining…' : 'Join household'}
            </button>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={moveItemsOnJoin}
              onChange={(e) => setMoveItemsOnJoin(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Move my current solo pantry items and shopping list into the shared household</span>
          </label>
        </form>
      </section>
    </div>
  );
}

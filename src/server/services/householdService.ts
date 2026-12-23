import crypto from 'node:crypto';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  consumptionRecords,
  householdInvites,
  households,
  pantryItems,
  recipes,
  shoppingListItems,
  shoppingLists,
  users,
} from '../../db/schema.ts';
import { sendHouseholdInviteEmail } from './emailService.ts';

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(): string {
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return code;
}

export async function createUniqueInviteCode(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generateInviteCode();
    const existing = await db
      .select({ id: households.id })
      .from(households)
      .where(eq(households.inviteCode, candidate))
      .limit(1);
    if (existing.length === 0) return candidate;
  }
  return crypto.randomBytes(5).toString('hex').toUpperCase();
}

async function backfillUserRowsToHousehold(userId: number, householdId: number): Promise<void> {
  await Promise.all([
    db.update(pantryItems).set({ householdId }).where(and(eq(pantryItems.userId, userId))),
    db.update(recipes).set({ householdId }).where(and(eq(recipes.userId, userId))),
    db.update(consumptionRecords).set({ householdId }).where(and(eq(consumptionRecords.userId, userId))),
    db.update(shoppingLists).set({ householdId }).where(and(eq(shoppingLists.userId, userId))),
    db.update(shoppingListItems).set({ householdId }).where(and(eq(shoppingListItems.userId, userId))),
  ]);
}

async function moveUserHouseholdItems(fromHouseholdId: number, toHouseholdId: number): Promise<void> {
  if (fromHouseholdId === toHouseholdId) return;
  await Promise.all([
    db.update(pantryItems).set({ householdId: toHouseholdId }).where(eq(pantryItems.householdId, fromHouseholdId)),
    db.update(recipes).set({ householdId: toHouseholdId }).where(eq(recipes.householdId, fromHouseholdId)),
    db
      .update(consumptionRecords)
      .set({ householdId: toHouseholdId })
      .where(eq(consumptionRecords.householdId, fromHouseholdId)),
    db.update(shoppingLists).set({ householdId: toHouseholdId }).where(eq(shoppingLists.householdId, fromHouseholdId)),
    db
      .update(shoppingListItems)
      .set({ householdId: toHouseholdId })
      .where(eq(shoppingListItems.householdId, fromHouseholdId)),
  ]);
}

async function createPersonalHouseholdForUser(user: typeof users.$inferSelect) {
  const inviteCode = await createUniqueInviteCode();
  const baseName = (user.displayName || user.email.split('@')[0] || 'My').trim();
  const [createdHousehold] = await db
    .insert(households)
    .values({
      name: `${baseName}'s Household`.slice(0, 60),
      inviteCode,
    })
    .returning();

  const [updatedUser] = await db
    .update(users)
    .set({
      householdId: createdHousehold.id,
      householdRole: 'OWNER',
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .returning();

  return { household: createdHousehold, user: updatedUser ?? user };
}

export async function ensureUserHousehold(user: typeof users.$inferSelect) {
  if (user.householdId) {
    const [existing] = await db
      .select()
      .from(households)
      .where(eq(households.id, user.householdId))
      .limit(1);
    if (existing) {
      return { user, household: existing };
    }
  }

  const { household, user: updatedUser } = await createPersonalHouseholdForUser(user);
  await backfillUserRowsToHousehold(user.id, household.id);
  return { user: updatedUser, household };
}

export async function getMemberNameMap(householdId: number): Promise<Map<number, string>> {
  const members = await db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .where(eq(users.householdId, householdId));
  return new Map(members.map((m) => [m.id, m.displayName]));
}

export async function getHouseholdDetails(user: typeof users.$inferSelect) {
  const ensured = await ensureUserHousehold(user);
  const hid = ensured.household.id;
  const isOwner = ensured.user.householdRole === 'OWNER';

  const members = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      email: users.email,
      householdRole: users.householdRole,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.householdId, hid))
    .orderBy(asc(users.createdAt));

  const pendingInvites = isOwner
    ? await db
        .select({
          id: householdInvites.id,
          email: householdInvites.email,
          status: householdInvites.status,
          createdAt: householdInvites.createdAt,
        })
        .from(householdInvites)
        .where(and(eq(householdInvites.householdId, hid), eq(householdInvites.status, 'pending')))
        .orderBy(desc(householdInvites.createdAt))
    : [];

  return {
    id: ensured.household.id,
    name: ensured.household.name,
    inviteCode: isOwner ? ensured.household.inviteCode : null,
    isOwner,
    members: members.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      email: m.email,
      role: m.householdRole === 'OWNER' ? 'OWNER' : 'MEMBER',
      joinedAt: m.createdAt.toISOString(),
    })),
    pendingInvites: pendingInvites.map((inv) => ({
      id: inv.id,
      email: inv.email,
      status: inv.status,
      createdAt: inv.createdAt.toISOString(),
    })),
  };
}

export async function listMyPendingInvites(user: typeof users.$inferSelect) {
  const email = user.email.trim().toLowerCase();
  if (!email) return [];

  const rows = await db
    .select({
      id: householdInvites.id,
      email: householdInvites.email,
      status: householdInvites.status,
      createdAt: householdInvites.createdAt,
      householdId: householdInvites.householdId,
      householdName: households.name,
      invitedByName: users.displayName,
    })
    .from(householdInvites)
    .innerJoin(households, eq(householdInvites.householdId, households.id))
    .innerJoin(users, eq(householdInvites.invitedByUserId, users.id))
    .where(and(eq(householdInvites.email, email), eq(householdInvites.status, 'pending')))
    .orderBy(desc(householdInvites.createdAt));

  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    householdId: r.householdId,
    householdName: r.householdName,
    invitedByName: r.invitedByName,
  }));
}

export async function renameHousehold(user: typeof users.$inferSelect, name: string) {
  const ensured = await ensureUserHousehold(user);
  if (ensured.user.householdRole !== 'OWNER') {
    throw Object.assign(new Error('Only the household owner can rename this household.'), { statusCode: 403 });
  }
  const [updated] = await db
    .update(households)
    .set({ name: name.trim(), updatedAt: new Date() })
    .where(eq(households.id, ensured.household.id))
    .returning();
  return updated;
}

export async function regenerateInviteCode(user: typeof users.$inferSelect) {
  const ensured = await ensureUserHousehold(user);
  if (ensured.user.householdRole !== 'OWNER') {
    throw Object.assign(new Error('Only the household owner can regenerate the invite code.'), { statusCode: 403 });
  }
  const inviteCode = await createUniqueInviteCode();
  const [updated] = await db
    .update(households)
    .set({ inviteCode, updatedAt: new Date() })
    .where(eq(households.id, ensured.household.id))
    .returning();
  return updated;
}

export async function createHouseholdInvite(user: typeof users.$inferSelect, rawEmail: string) {
  const ensured = await ensureUserHousehold(user);
  if (ensured.user.householdRole !== 'OWNER') {
    throw Object.assign(new Error('Only the household owner can invite members.'), { statusCode: 403 });
  }

  const email = rawEmail.trim().toLowerCase();
  if (email === user.email.trim().toLowerCase()) {
    throw Object.assign(new Error('You are already in this household.'), { statusCode: 400 });
  }

  const alreadyMember = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.householdId, ensured.household.id), eq(users.email, email)))
    .limit(1);
  if (alreadyMember.length > 0) {
    throw Object.assign(new Error('That email is already a member of your household.'), { statusCode: 409 });
  }

  const [invite] = await db
    .insert(householdInvites)
    .values({
      householdId: ensured.household.id,
      email,
      invitedByUserId: user.id,
      status: 'pending',
    })
    .onConflictDoUpdate({
      target: [householdInvites.householdId, householdInvites.email],
      set: {
        status: 'pending',
        invitedByUserId: user.id,
        createdAt: new Date(),
      },
    })
    .returning();

  const emailRes = await sendHouseholdInviteEmail(
    email,
    user.displayName,
    ensured.household.name,
    ensured.household.inviteCode,
  ).catch((err) => {
    console.warn('Household invite email failed:', err);
    return {
      sent: false,
      configured: true,
      reason: err instanceof Error ? err.message : 'Could not deliver invite email.',
    };
  });

  return {
    invite: {
      id: invite.id,
      email: invite.email,
      status: invite.status,
      createdAt: invite.createdAt.toISOString(),
    },
    emailSent: emailRes.sent,
    emailReason: emailRes.reason,
  };
}

export async function revokeHouseholdInvite(user: typeof users.$inferSelect, inviteId: number) {
  const ensured = await ensureUserHousehold(user);
  if (ensured.user.householdRole !== 'OWNER') {
    throw Object.assign(new Error('Only the household owner can revoke invites.'), { statusCode: 403 });
  }

  const [updated] = await db
    .update(householdInvites)
    .set({ status: 'revoked' })
    .where(and(eq(householdInvites.id, inviteId), eq(householdInvites.householdId, ensured.household.id)))
    .returning();

  if (!updated) {
    throw Object.assign(new Error('Invite not found.'), { statusCode: 404 });
  }
  return updated;
}

async function moveUserIntoTargetHousehold(
  user: typeof users.$inferSelect,
  targetHouseholdId: number,
  moveItems: boolean,
) {
  const ensured = await ensureUserHousehold(user);
  const oldHouseholdId = ensured.household.id;

  if (oldHouseholdId === targetHouseholdId) {
    return { oldHouseholdId, newHouseholdId: targetHouseholdId, alreadyMember: true };
  }

  const otherMembersInOld = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.householdId, oldHouseholdId), ne(users.id, user.id)))
    .limit(1);

  if (moveItems && otherMembersInOld.length === 0) {
    await moveUserHouseholdItems(oldHouseholdId, targetHouseholdId);
  }

  await db
    .update(users)
    .set({
      householdId: targetHouseholdId,
      householdRole: 'MEMBER',
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  await db
    .update(householdInvites)
    .set({ status: 'accepted' })
    .where(
      and(
        eq(householdInvites.householdId, targetHouseholdId),
        eq(householdInvites.email, user.email.trim().toLowerCase()),
        eq(householdInvites.status, 'pending'),
      ),
    );

  // Clean up empty previous solo household if no one remains
  if (otherMembersInOld.length === 0) {
    await db.delete(households).where(eq(households.id, oldHouseholdId));
  }

  return { oldHouseholdId, newHouseholdId: targetHouseholdId, alreadyMember: false };
}

export async function joinHouseholdByCode(
  user: typeof users.$inferSelect,
  rawCode: string,
  moveItems = true,
) {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length < 6) {
    throw Object.assign(new Error('Please enter a valid household invite code.'), { statusCode: 400 });
  }

  const [target] = await db
    .select()
    .from(households)
    .where(eq(households.inviteCode, normalized))
    .limit(1);

  if (!target) {
    throw Object.assign(new Error('No household found with that invite code.'), { statusCode: 404 });
  }

  return moveUserIntoTargetHousehold(user, target.id, moveItems);
}

export async function acceptInviteById(
  user: typeof users.$inferSelect,
  inviteId: number,
  moveItems = true,
) {
  const email = user.email.trim().toLowerCase();
  const [invite] = await db
    .select()
    .from(householdInvites)
    .where(
      and(
        eq(householdInvites.id, inviteId),
        eq(householdInvites.email, email),
        eq(householdInvites.status, 'pending'),
      ),
    )
    .limit(1);

  if (!invite) {
    throw Object.assign(new Error('Pending invite not found for your account.'), { statusCode: 404 });
  }

  return moveUserIntoTargetHousehold(user, invite.householdId, moveItems);
}

export async function removeHouseholdMember(user: typeof users.$inferSelect, memberId: number) {
  const ensured = await ensureUserHousehold(user);
  if (ensured.user.householdRole !== 'OWNER') {
    throw Object.assign(new Error('Only the household owner can remove members.'), { statusCode: 403 });
  }
  if (memberId === user.id) {
    throw Object.assign(new Error('You cannot remove yourself from the household.'), { statusCode: 400 });
  }

  const [member] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, memberId), eq(users.householdId, ensured.household.id)))
    .limit(1);

  if (!member) {
    throw Object.assign(new Error('Household member not found.'), { statusCode: 404 });
  }

  await createPersonalHouseholdForUser(member);
  return { householdId: ensured.household.id, removedUserId: member.id };
}

export async function leaveHousehold(user: typeof users.$inferSelect) {
  const ensured = await ensureUserHousehold(user);
  if (ensured.user.householdRole === 'OWNER') {
    throw Object.assign(
      new Error('Household owners cannot leave. Remove other members or stay as owner.'),
      { statusCode: 400 },
    );
  }

  const oldHouseholdId = ensured.household.id;
  const created = await createPersonalHouseholdForUser(ensured.user);
  return { oldHouseholdId, newHouseholdId: created.household.id };
}

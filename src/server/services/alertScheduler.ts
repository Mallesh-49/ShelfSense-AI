import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { pantryItems, users } from '../../db/schema.ts';
import { getDaysRemaining, getExpirationStatus } from './pantryHelpers.ts';
import {
  EMAIL_ALERT_PREFIX,
  hasUrgentEmailBeenSent,
  listUserNotifications,
  recordUrgentEmailSent,
  syncExpirationNotifications,
} from './notificationService.ts';
import {
  getEmailConfigStatus,
  sendExpirationDigestEmail,
  statusBadgeLabel,
  type DigestAlertItem,
} from './emailService.ts';
import { sendPushToHousehold, sendPushToUser } from './pushService.ts';

export const EMAIL_URGENT_DAYS = 2;
export const SCHEDULER_INTERVAL_HOURS = 6;
const SCHEDULER_INTERVAL_MS = SCHEDULER_INTERVAL_HOURS * 60 * 60 * 1000;
const INITIAL_DELAY_MS = 30 * 1000;

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let initialTimer: ReturnType<typeof setTimeout> | null = null;
let isRunning = false;
let lastRunAt: string | null = null;

export interface UrgentItemEmailResult {
  triggered: boolean;
  sent: boolean;
  reason?: string;
  statusLabel?: string;
}

function urgentEmailEventKey(
  itemId: number,
  expirationDate: string,
  status: 'expired' | 'urgent',
): string {
  return `${EMAIL_ALERT_PREFIX}${itemId}:${expirationDate}:${status}`;
}

function toUrgentDigestItem(
  item: typeof pantryItems.$inferSelect,
): { itemId: number; digestItem: DigestAlertItem; eventKey: string; severity: 'expired' | 'urgent' } | null {
  const daysRemaining = getDaysRemaining(item.expirationDate);
  if (daysRemaining > EMAIL_URGENT_DAYS) return null;
  const severity: 'expired' | 'urgent' = daysRemaining < 0 ? 'expired' : 'urgent';
  return {
    itemId: item.id,
    severity,
    eventKey: urgentEmailEventKey(item.id, item.expirationDate, severity),
    digestItem: {
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      storageLocation: item.storageLocation,
      expirationDate: item.expirationDate,
      daysRemaining,
      status: severity,
    },
  };
}

export function getSchedulerStatus() {
  const emailCfg = getEmailConfigStatus();
  return {
    active: schedulerTimer !== null || initialTimer !== null,
    intervalHours: SCHEDULER_INTERVAL_HOURS,
    urgentDaysThreshold: EMAIL_URGENT_DAYS,
    lastRunAt,
    emailConfigured: emailCfg.configured,
    senderAddress: emailCfg.configured ? emailCfg.from : null,
  };
}

export async function getUserExpiringDigestItems(
  userId: number,
  alertDays: number = EMAIL_URGENT_DAYS,
  householdId?: number | null,
): Promise<DigestAlertItem[]> {
  const scopeFilter = householdId
    ? eq(pantryItems.householdId, householdId)
    : eq(pantryItems.userId, userId);
  const rows = await db.select().from(pantryItems).where(scopeFilter);
  const result: DigestAlertItem[] = [];

  for (const item of rows) {
    const daysRemaining = getDaysRemaining(item.expirationDate);
    const status = getExpirationStatus(daysRemaining);
    if (status === 'fresh' && daysRemaining > alertDays) continue;
    if (status === 'expired' || status === 'urgent' || daysRemaining <= alertDays) {
      result.push({
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        storageLocation: item.storageLocation,
        expirationDate: item.expirationDate,
        daysRemaining,
        status: status === 'expired' ? 'expired' : status === 'urgent' ? 'urgent' : 'expiring_soon',
      });
    }
  }

  return result.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

export async function checkAndSendUrgentEmailForItem(
  userId: number,
  item: typeof pantryItems.$inferSelect,
): Promise<UrgentItemEmailResult> {
  const candidate = toUrgentDigestItem(item);
  if (!candidate) {
    return { triggered: false, sent: false };
  }

  const statusLabel = statusBadgeLabel(candidate.digestItem);

  try {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user || !user.emailNotifications || !user.email) {
      return { triggered: false, sent: false, statusLabel };
    }

    const alreadySent = await hasUrgentEmailBeenSent(user.id, candidate.eventKey);
    if (alreadySent) {
      return { triggered: false, sent: false, statusLabel };
    }

    if (!getEmailConfigStatus().configured) {
      return {
        triggered: true,
        sent: false,
        statusLabel,
        reason: 'Email alerts are not configured in Settings > Secrets yet.',
      };
    }

    const sendRes = await sendExpirationDigestEmail(user.email, user.displayName, [candidate.digestItem]);
    if (sendRes.sent) {
      await recordUrgentEmailSent(
        user.id,
        candidate.itemId,
        candidate.eventKey,
        `Emailed alert: ${item.name} — ${statusLabel}`,
        `${item.quantity} ${item.unit} (${item.expirationDate})`,
        candidate.severity,
      );
      return { triggered: true, sent: true, statusLabel };
    }

    return { triggered: true, sent: false, statusLabel, reason: sendRes.reason };
  } catch (error) {
    console.warn(`Urgent item email alert failed for item ${item.id}:`, error);
    return {
      triggered: true,
      sent: false,
      statusLabel,
      reason: error instanceof Error ? error.message : 'Could not send urgent expiry email.',
    };
  }
}

export async function checkAndSendUrgentEmailForHouseholdItem(
  actingUserId: number,
  householdId: number | null | undefined,
  item: typeof pantryItems.$inferSelect,
): Promise<UrgentItemEmailResult> {
  // Also send browser push notifications to subscribed devices for <= 2-day items
  const urgentCandidate = toUrgentDigestItem(item);
  if (urgentCandidate) {
    const label = statusBadgeLabel(urgentCandidate.digestItem);
    const pushPayload = {
      title: `${item.name} — ${label}`,
      body: `${item.quantity} ${item.unit} in ${item.storageLocation} (expires ${item.expirationDate})`,
      url: '/pantry',
      tag: urgentCandidate.eventKey,
    };
    const pushPromise = householdId
      ? sendPushToHousehold(householdId, pushPayload)
      : sendPushToUser(actingUserId, pushPayload);
    pushPromise.catch((err) => console.warn('Non-fatal push delivery failed:', err));
  }

  if (!householdId) {
    return checkAndSendUrgentEmailForItem(actingUserId, item);
  }
  const members = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.householdId, householdId));

  if (members.length === 0) {
    return checkAndSendUrgentEmailForItem(actingUserId, item);
  }

  let primaryResult: UrgentItemEmailResult = { triggered: false, sent: false };
  for (const member of members) {
    const res = await checkAndSendUrgentEmailForItem(member.id, item);
    if (member.id === actingUserId) {
      primaryResult = res;
    } else if (!primaryResult.sent && res.sent) {
      primaryResult = res;
    }
  }
  return primaryResult;
}

export async function runExpirationCheckForUser(
  userId: number,
  options: { sendEmailIfNew?: boolean } = {},
) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) {
    throw new Error('User not found.');
  }

  const householdId = user.householdId;
  const newlyCreated = await syncExpirationNotifications(user.id, user.expiryAlertDays, householdId);
  const digestItems = await getUserExpiringDigestItems(
    user.id,
    Math.max(user.expiryAlertDays, EMAIL_URGENT_DAYS),
    householdId,
  );
  const allNotifs = await listUserNotifications(user.id);
  const unreadCount = allNotifs.filter((n) => !n.isRead).length;

  let emailSent = false;
  let emailItemCount = 0;
  let emailReason: string | undefined;

  if (options.sendEmailIfNew && user.emailNotifications && user.email) {
    const scopeFilter = householdId
      ? eq(pantryItems.householdId, householdId)
      : eq(pantryItems.userId, user.id);
    const items = await db.select().from(pantryItems).where(scopeFilter);
    const unsentUrgent: Array<NonNullable<ReturnType<typeof toUrgentDigestItem>>> = [];

    for (const item of items) {
      const candidate = toUrgentDigestItem(item);
      if (!candidate) continue;
      const alreadySent = await hasUrgentEmailBeenSent(user.id, candidate.eventKey);
      if (!alreadySent) {
        unsentUrgent.push(candidate);
      }
    }

    unsentUrgent.sort((a, b) => a.digestItem.daysRemaining - b.digestItem.daysRemaining);
    emailItemCount = unsentUrgent.length;

    if (unsentUrgent.length > 0) {
      if (!getEmailConfigStatus().configured) {
        emailReason = 'SMTP settings (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured in Settings > Secrets yet.';
      } else {
        try {
          const sendRes = await sendExpirationDigestEmail(
            user.email,
            user.displayName,
            unsentUrgent.map((u) => u.digestItem),
          );
          if (sendRes.sent) {
            emailSent = true;
            for (const entry of unsentUrgent) {
              const label = statusBadgeLabel(entry.digestItem);
              await recordUrgentEmailSent(
                user.id,
                entry.itemId,
                entry.eventKey,
                `Emailed alert: ${entry.digestItem.name} — ${label}`,
                `${entry.digestItem.quantity} ${entry.digestItem.unit} (${entry.digestItem.expirationDate})`,
                entry.severity,
              );
            }
          } else {
            emailReason = sendRes.reason;
          }
        } catch (emailErr) {
          console.warn(`Scheduled email digest failed for user ${user.id}:`, emailErr);
          emailReason = emailErr instanceof Error ? emailErr.message : 'Could not send urgent expiry email.';
        }
      }
    }
  }

  return {
    createdAlerts: newlyCreated.length,
    totalUnread: unreadCount,
    expiredCount: digestItems.filter((i) => i.status === 'expired').length,
    expiringCount: digestItems.filter((i) => i.status !== 'expired').length,
    urgentDueCount: digestItems.filter((i) => i.daysRemaining <= EMAIL_URGENT_DAYS).length,
    emailSent,
    emailItemCount,
    emailReason,
  };
}

export async function runScheduledExpirationSweep() {
  if (isRunning) return;
  isRunning = true;
  try {
    const allUsers = await db.select({ id: users.id }).from(users);
    let totalCreated = 0;
    let totalEmails = 0;

    for (const u of allUsers) {
      try {
        const res = await runExpirationCheckForUser(u.id, { sendEmailIfNew: true });
        totalCreated += res.createdAlerts;
        if (res.emailSent) totalEmails += 1;
      } catch (userErr) {
        console.warn(`Alert sweep failed for user ${u.id}:`, userErr);
      }
    }

    lastRunAt = new Date().toISOString();
    if (totalCreated > 0 || totalEmails > 0) {
      console.log(`Expiration sweep complete: ${totalCreated} new alert(s), ${totalEmails} email(s) sent.`);
    }
  } catch (error) {
    console.warn('Scheduled expiration sweep skipped due to transient error:', error);
  } finally {
    isRunning = false;
  }
}

export function startExpirationScheduler() {
  if (schedulerTimer || initialTimer) return;
  // Delay initial sweep so startup never performs an eager DB probe
  initialTimer = setTimeout(() => {
    initialTimer = null;
    void runScheduledExpirationSweep();
  }, INITIAL_DELAY_MS);
  initialTimer.unref?.();

  schedulerTimer = setInterval(() => {
    void runScheduledExpirationSweep();
  }, SCHEDULER_INTERVAL_MS);
  schedulerTimer.unref?.();
}

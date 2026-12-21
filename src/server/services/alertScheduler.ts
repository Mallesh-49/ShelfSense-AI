import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { pantryItems, users } from '../../db/schema.ts';
import { getDaysRemaining, getExpirationStatus } from './pantryHelpers.ts';
import { listUserNotifications, syncExpirationNotifications } from './notificationService.ts';
import { getEmailConfigStatus, sendExpirationDigestEmail, type DigestAlertItem } from './emailService.ts';

export const SCHEDULER_INTERVAL_HOURS = 6;
const SCHEDULER_INTERVAL_MS = SCHEDULER_INTERVAL_HOURS * 60 * 60 * 1000;
const INITIAL_DELAY_MS = 30 * 1000;

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let initialTimer: ReturnType<typeof setTimeout> | null = null;
let isRunning = false;
let lastRunAt: string | null = null;

export function getSchedulerStatus() {
  const emailCfg = getEmailConfigStatus();
  return {
    active: schedulerTimer !== null || initialTimer !== null,
    intervalHours: SCHEDULER_INTERVAL_HOURS,
    lastRunAt,
    emailConfigured: emailCfg.configured,
    senderAddress: emailCfg.configured ? emailCfg.from : null,
  };
}

export async function getUserExpiringDigestItems(userId: number, alertDays: number): Promise<DigestAlertItem[]> {
  const rows = await db.select().from(pantryItems).where(eq(pantryItems.userId, userId));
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

export async function runExpirationCheckForUser(
  userId: number,
  options: { sendEmailIfNew?: boolean } = {},
) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) {
    throw new Error('User not found.');
  }

  const newlyCreated = await syncExpirationNotifications(user.id, user.expiryAlertDays);
  const digestItems = await getUserExpiringDigestItems(user.id, user.expiryAlertDays);
  const allNotifs = await listUserNotifications(user.id);
  const unreadCount = allNotifs.filter((n) => !n.isRead).length;

  let emailSent = false;
  if (
    options.sendEmailIfNew &&
    user.emailNotifications &&
    user.email &&
    newlyCreated.length > 0 &&
    digestItems.length > 0 &&
    getEmailConfigStatus().configured
  ) {
    try {
      const sendRes = await sendExpirationDigestEmail(user.email, user.displayName, digestItems);
      emailSent = sendRes.sent;
    } catch (emailErr) {
      console.warn(`Scheduled email digest failed for user ${user.id}:`, emailErr);
    }
  }

  return {
    createdAlerts: newlyCreated.length,
    totalUnread: unreadCount,
    expiredCount: digestItems.filter((i) => i.status === 'expired').length,
    expiringCount: digestItems.filter((i) => i.status !== 'expired').length,
    emailSent,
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

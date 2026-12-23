import { and, desc, eq, notLike } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { notifications, pantryItems } from '../../db/schema.ts';
import { getDaysRemaining, getExpirationStatus } from './pantryHelpers.ts';

export const EMAIL_ALERT_PREFIX = 'email_alert:';

export async function syncExpirationNotificationForItem(
  userId: number,
  item: typeof pantryItems.$inferSelect,
  alertDays = 7,
): Promise<typeof notifications.$inferSelect | null> {
  const days = getDaysRemaining(item.expirationDate);
  const status = getExpirationStatus(days);

  if (status === 'fresh' && days > alertDays) {
    return null;
  }

  let severity: 'warning' | 'urgent' | 'expired' = 'warning';
  let title = '';
  let message = '';

  if (status === 'expired') {
    severity = 'expired';
    title = `${item.name} has expired`;
    const ago = Math.abs(days);
    message = `Expired ${ago} day${ago === 1 ? '' : 's'} ago (${item.expirationDate}). Check freshness before use or record as wasted.`;
  } else if (status === 'urgent') {
    severity = 'urgent';
    title = `${item.name} expires ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}`;
    message = `${item.quantity} ${item.unit} in ${item.storageLocation} needs to be cooked soon to avoid waste.`;
  } else if (days <= alertDays) {
    severity = 'warning';
    title = `${item.name} expiring in ${days} days`;
    message = `Plan a meal with ${item.quantity} ${item.unit} of ${item.name} stored in ${item.storageLocation}.`;
  } else {
    return null;
  }

  // Deduplicated per user, item, expiration date, and severity bucket
  const eventKey = `expiry:${item.id}:${item.expirationDate}:${severity}`;

  const [inserted] = await db
    .insert(notifications)
    .values({
      userId,
      pantryItemId: item.id,
      eventKey,
      title,
      message,
      severity,
      isRead: false,
    })
    .onConflictDoNothing({
      target: [notifications.userId, notifications.eventKey],
    })
    .returning();

  return inserted ?? null;
}

export async function syncExpirationNotifications(
  userId: number,
  alertDays = 7,
  householdId?: number | null,
): Promise<Array<typeof notifications.$inferSelect>> {
  try {
    const scopeFilter = householdId
      ? eq(pantryItems.householdId, householdId)
      : eq(pantryItems.userId, userId);
    const items = await db.select().from(pantryItems).where(scopeFilter);
    const newlyCreated: Array<typeof notifications.$inferSelect> = [];

    for (const item of items) {
      const created = await syncExpirationNotificationForItem(userId, item, alertDays);
      if (created) {
        newlyCreated.push(created);
      }
    }
    return newlyCreated;
  } catch (error) {
    console.error('Failed to sync expiration notifications:', error);
    throw new Error('Could not refresh expiration notifications.', { cause: error });
  }
}

export async function hasUrgentEmailBeenSent(userId: number, eventKey: string): Promise<boolean> {
  const rows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.eventKey, eventKey)))
    .limit(1);
  return rows.length > 0;
}

export async function recordUrgentEmailSent(
  userId: number,
  pantryItemId: number,
  eventKey: string,
  title: string,
  message: string,
  severity: 'urgent' | 'expired',
): Promise<void> {
  await db
    .insert(notifications)
    .values({
      userId,
      pantryItemId,
      eventKey,
      title,
      message,
      severity,
      isRead: true,
    })
    .onConflictDoNothing({
      target: [notifications.userId, notifications.eventKey],
    });
}

export async function listUserNotifications(userId: number) {
  try {
    return await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, userId), notLike(notifications.eventKey, `${EMAIL_ALERT_PREFIX}%`)))
      .orderBy(desc(notifications.createdAt))
      .limit(40);
  } catch (error) {
    console.error('Failed to load notifications:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function markNotificationRead(userId: number, notificationId: number) {
  try {
    const updated = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    console.error('Failed to update notification:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function markAllNotificationsRead(userId: number) {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.userId, userId), notLike(notifications.eventKey, `${EMAIL_ALERT_PREFIX}%`)));
  } catch (error) {
    console.error('Failed to mark all notifications read:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

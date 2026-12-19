import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { notifications, pantryItems } from '../../db/schema.ts';
import { getDaysRemaining, getExpirationStatus } from './pantryHelpers.ts';

export async function syncExpirationNotificationForItem(
  userId: number,
  item: typeof pantryItems.$inferSelect,
  alertDays = 7,
): Promise<void> {
  const days = getDaysRemaining(item.expirationDate);
  const status = getExpirationStatus(days);

  if (status === 'fresh' && days > alertDays) {
    return;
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
    return;
  }

  // Deduplicated per user, item, expiration date, and severity bucket
  const eventKey = `expiry:${item.id}:${item.expirationDate}:${severity}`;

  await db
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
    });
}

export async function syncExpirationNotifications(userId: number, alertDays = 7): Promise<void> {
  try {
    const items = await db.select().from(pantryItems).where(eq(pantryItems.userId, userId));

    for (const item of items) {
      await syncExpirationNotificationForItem(userId, item, alertDays);
    }
  } catch (error) {
    console.error('Failed to sync expiration notifications:', error);
    throw new Error('Could not refresh expiration notifications.', { cause: error });
  }
}

export async function listUserNotifications(userId: number) {
  try {
    return await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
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
      .where(eq(notifications.userId, userId));
  } catch (error) {
    console.error('Failed to mark all notifications read:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

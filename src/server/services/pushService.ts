import * as webpush from 'web-push';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { pushSubscriptions, users } from '../../db/schema.ts';

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

interface VapidState {
  publicKey: string;
  privateKey: string;
  subject: string;
  ephemeral: boolean;
}

let vapidState: VapidState | null = null;

function cleanEnv(value?: string): string {
  return (value ?? '').trim().replace(/^['"]+|['"]+$/g, '');
}

export function normalizeVapidSubject(raw?: string): string {
  const cleaned = cleanEnv(raw);
  if (!cleaned) return 'mailto:alerts@smartpantry.local';
  if (/^(mailto:|https?:\/\/)/i.test(cleaned)) {
    try {
      new URL(cleaned);
      return cleaned;
    } catch {
      return 'mailto:alerts@smartpantry.local';
    }
  }
  if (cleaned.includes('@') && !/\s/.test(cleaned)) {
    const candidate = `mailto:${cleaned}`;
    try {
      new URL(candidate);
      return candidate;
    } catch {
      return 'mailto:alerts@smartpantry.local';
    }
  }
  return 'mailto:alerts@smartpantry.local';
}

function ensureVapid(): VapidState {
  if (vapidState) return vapidState;

  const envPub = cleanEnv(process.env['VAPID_PUBLIC_KEY']);
  const envPriv = cleanEnv(process.env['VAPID_PRIVATE_KEY']);
  const envSubject = normalizeVapidSubject(process.env['VAPID_SUBJECT']);

  if (envPub && envPriv) {
    vapidState = { publicKey: envPub, privateKey: envPriv, subject: envSubject, ephemeral: false };
  } else {
    const generated = webpush.generateVAPIDKeys();
    vapidState = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: envSubject,
      ephemeral: true,
    };
  }

  webpush.setVapidDetails(vapidState.subject, vapidState.publicKey, vapidState.privateKey);
  return vapidState;
}

export function getVapidPublicKey(): { publicKey: string; persistent: boolean } {
  const state = ensureVapid();
  return { publicKey: state.publicKey, persistent: !state.ephemeral };
}

export function isValidPushEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host === '0.0.0.0' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      host === '::1' ||
      host.startsWith('[fc') ||
      host.startsWith('[fd') ||
      host.startsWith('[fe80:') ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function savePushSubscription(
  userId: number,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent?: string,
) {
  if (!isValidPushEndpoint(sub.endpoint)) {
    throw Object.assign(new Error('Invalid push subscription endpoint.'), { statusCode: 400 });
  }

  const [saved] = await db
    .insert(pushSubscriptions)
    .values({
      userId,
      endpoint: sub.endpoint,
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
      userAgent: userAgent ? userAgent.slice(0, 240) : null,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        userAgent: userAgent ? userAgent.slice(0, 240) : null,
      },
    })
    .returning();

  return saved;
}

export async function removePushSubscription(userId: number, endpoint: string) {
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function getUserPushSubscriptionCount(userId: number): Promise<number> {
  const rows = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return rows.length;
}

export async function sendPushToUser(
  userId: number,
  payload: PushNotificationPayload,
): Promise<{ sentCount: number; failedCount: number }> {
  ensureVapid();
  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));

  if (subs.length === 0) {
    return { sentCount: 0, failedCount: 0 };
  }

  const serialized = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/pantry',
    tag: payload.tag || 'smart-pantry-alert',
  });

  let sentCount = 0;
  let failedCount = 0;

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        serialized,
        { TTL: 86400 },
      );
      sentCount += 1;
    } catch (error) {
      failedCount += 1;
      const status = (error as { statusCode?: number } | null)?.statusCode;
      if (status === 404 || status === 410) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id)).catch(() => {});
      }
    }
  }

  return { sentCount, failedCount };
}

export async function sendPushToHousehold(
  householdId: number | null | undefined,
  payload: PushNotificationPayload,
  excludeUserId?: number,
): Promise<{ sentCount: number; failedCount: number }> {
  if (!householdId) return { sentCount: 0, failedCount: 0 };

  const members = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.householdId, householdId));

  let sentCount = 0;
  let failedCount = 0;

  for (const m of members) {
    if (excludeUserId && m.id === excludeUserId) continue;
    const res = await sendPushToUser(m.id, payload);
    sentCount += res.sentCount;
    failedCount += res.failedCount;
  }

  return { sentCount, failedCount };
}

import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, Loader2, Send, Smartphone } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll('-', '+').replaceAll('_', '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushNotificationsCard() {
  const { isInstalled } = usePWAInstall();
  const [supported, setSupported] = useState(true);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [subscribed, setSubscribed] = useState(false);
  const [deviceCount, setDeviceCount] = useState(0);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [persistentKeys, setPersistentKeys] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPushStatus = useCallback(async () => {
    const canPush =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setSupported(canPush);
    if (canPush) {
      setPermission(Notification.permission);
    }

    try {
      const res = await authFetch('/api/push/status');
      if (res.ok) {
        const data = await res.json();
        setPublicKey(data.publicKey ?? null);
        setPersistentKeys(Boolean(data.persistent));
        setDeviceCount(data.deviceCount ?? 0);
        setSubscribed(Boolean(data.subscribed));
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void loadPushStatus();
  }, [loadPushStatus]);

  const handleEnable = async () => {
    try {
      setBusy(true);
      setError(null);
      setMessage(null);

      if (!supported) {
        throw new Error('This browser does not support Web Push notifications.');
      }

      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        throw new Error('Notifications permission was blocked. Allow notifications in browser site settings.');
      }

      let key = publicKey;
      if (!key) {
        const res = await authFetch('/api/push/status');
        const data = await res.json();
        key = data.publicKey;
        setPublicKey(key);
      }
      if (!key) {
        throw new Error('Push service key is not available yet.');
      }

      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key),
        }));

      const res = await authFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(subscription.toJSON()),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not register this device for push alerts.');
      }

      setSubscribed(true);
      setDeviceCount(body.deviceCount ?? 1);
      setMessage('Browser push notifications enabled on this device.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enable push notifications.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    try {
      setBusy(true);
      setError(null);
      setMessage(null);

      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.ready;
        const sub = await registration.pushManager.getSubscription();
        if (sub) {
          await authFetch('/api/push/unsubscribe', {
            method: 'DELETE',
            body: JSON.stringify({ endpoint: sub.endpoint }),
          });
          await sub.unsubscribe();
        }
      }

      await loadPushStatus();
      setMessage('Browser push notifications disabled on this device.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disable push notifications.');
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    try {
      setTesting(true);
      setError(null);
      setMessage(null);
      const res = await authFetch('/api/push/test', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not send test push notification.');
      }
      if ((body.sentCount ?? 0) > 0) {
        setMessage(`Test notification sent to ${body.sentCount} device${body.sentCount === 1 ? '' : 's'}.`);
      } else {
        setError('No active push subscriptions received the test. Try disabling and re-enabling push on this device.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test notification failed.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="space-y-4 rounded-xl border border-[#E2E8E5] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Smartphone className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Browser Push &amp; Installable App</span>
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Receive instant browser alerts when household items expire in 2 days or less, and install Smart Pantry AI on your phone or desktop for offline pantry viewing.
          </p>
        </div>

        <div className="text-right text-xs">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Status</div>
          <div className={subscribed ? 'font-semibold text-emerald-700' : 'font-semibold text-slate-600'}>
            {isInstalled ? 'Installed · ' : ''}
            {subscribed ? `${deviceCount} device${deviceCount === 1 ? '' : 's'} active` : 'Not enabled'}
          </div>
        </div>
      </div>

      {!supported && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          This browser doesn&apos;t support Web Push directly (on iPhone/iPad, install Smart Pantry AI to your Home Screen first).
        </div>
      )}

      {permission === 'denied' && supported && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Browser notifications are currently blocked. Open your browser&apos;s site permissions to allow notifications for Smart Pantry AI.
        </div>
      )}

      {!persistentKeys && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-600">
          Tip: Add <code className="font-mono font-semibold">VAPID_PUBLIC_KEY</code> and{' '}
          <code className="font-mono font-semibold">VAPID_PRIVATE_KEY</code> in AI Studio{' '}
          <strong>Settings &gt; Secrets</strong> so push subscriptions persist across server restarts.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {!subscribed ? (
          <button
            type="button"
            disabled={busy || !supported}
            onClick={() => void handleEnable()}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Bell className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{busy ? 'Enabling…' : 'Enable push alerts'}</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{testing ? 'Sending…' : 'Send test push'}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDisable()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8E5] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Disable on this device</span>
            </button>
          </>
        )}

        <PWAInstallButton />
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          {error}
        </div>
      )}
    </section>
  );
}

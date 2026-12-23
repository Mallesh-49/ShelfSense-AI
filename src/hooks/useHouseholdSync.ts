import { useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';

export type HouseholdSyncScope = 'pantry' | 'shopping' | 'waste' | 'recipes' | 'household';

export function useHouseholdSync(
  scopes: HouseholdSyncScope[],
  onSync: (scope: HouseholdSyncScope) => void,
) {
  const { user, profile } = useAuth();
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;
  const scopeKey = scopes.join(',');

  useEffect(() => {
    if (!user || !profile?.householdId) return;

    let closedByEffect = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    const allowed = new Set(scopeKey.split(',') as HouseholdSyncScope[]);

    const connect = async () => {
      if (closedByEffect) return;
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const url = `${protocol}//${window.location.host}/ws/household`;
        ws = new WebSocket(url);

        ws.onopen = async () => {
          attempt = 0;
          try {
            const token = await user.getIdToken();
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'auth', token }));
            }
          } catch {
            // Will retry on reconnect
          }
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as { type?: string; scope?: HouseholdSyncScope };
            if (msg?.type === 'household:sync' && msg.scope && allowed.has(msg.scope)) {
              onSyncRef.current(msg.scope);
            }
          } catch {
            // Ignore malformed messages
          }
        };

        ws.onclose = () => {
          if (closedByEffect) return;
          const delay = Math.min(30000, 2000 * Math.pow(1.6, attempt));
          attempt += 1;
          reconnectTimer = setTimeout(() => {
            void connect();
          }, delay);
        };

        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        // Silent fallback to manual/focus refresh if WS unavailable
      }
    };

    void connect();

    return () => {
      closedByEffect = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [user, profile?.householdId, scopeKey]);
}

import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

export type HouseholdSyncScope = 'pantry' | 'shopping' | 'waste' | 'recipes' | 'household';

interface ClientMeta {
  ws: WebSocket;
  userId: number;
  householdId: number;
  isAlive: boolean;
}

const rooms = new Map<number, Set<ClientMeta>>();
let wss: WebSocketServer | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

function removeClient(meta: ClientMeta) {
  const set = rooms.get(meta.householdId);
  if (!set) return;
  set.delete(meta);
  if (set.size === 0) {
    rooms.delete(meta.householdId);
  }
}

export function initHouseholdWebSocket(
  httpServer: HttpServer,
  resolveUserFromToken: (token: string) => Promise<{ id: number; householdId: number } | null>,
) {
  if (wss) return;

  wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/household',
  });

  wss.on('connection', (socket) => {
    let clientMeta: ClientMeta | null = null;

    const authTimeout = setTimeout(() => {
      if (!clientMeta) {
        socket.close(4001, 'Authentication required');
      }
    }, 10000);
    authTimeout.unref?.();

    socket.on('pong', () => {
      if (clientMeta) clientMeta.isAlive = true;
    });

    socket.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; token?: string };
        if (msg?.type === 'auth' && typeof msg.token === 'string' && msg.token.length > 10) {
          const resolved = await resolveUserFromToken(msg.token);
          if (!resolved) {
            socket.close(4003, 'Invalid authentication token');
            return;
          }

          clearTimeout(authTimeout);
          if (clientMeta) {
            removeClient(clientMeta);
          }

          clientMeta = {
            ws: socket,
            userId: resolved.id,
            householdId: resolved.householdId,
            isAlive: true,
          };

          let room = rooms.get(resolved.householdId);
          if (!room) {
            room = new Set();
            rooms.set(resolved.householdId, room);
          }
          room.add(clientMeta);

          socket.send(JSON.stringify({ type: 'auth:ok', householdId: resolved.householdId }));
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    socket.on('close', () => {
      clearTimeout(authTimeout);
      if (clientMeta) {
        removeClient(clientMeta);
        clientMeta = null;
      }
    });

    socket.on('error', () => {
      clearTimeout(authTimeout);
      if (clientMeta) {
        removeClient(clientMeta);
        clientMeta = null;
      }
    });
  });

  heartbeatTimer = setInterval(() => {
    for (const set of rooms.values()) {
      for (const meta of set) {
        if (!meta.isAlive) {
          removeClient(meta);
          meta.ws.terminate();
          continue;
        }
        meta.isAlive = false;
        meta.ws.ping();
      }
    }
  }, 30000);
  heartbeatTimer.unref?.();
}

export function broadcastHouseholdSync(householdId: number | null | undefined, scope: HouseholdSyncScope) {
  if (!householdId) return;
  const room = rooms.get(householdId);
  if (!room || room.size === 0) return;

  const payload = JSON.stringify({
    type: 'household:sync',
    scope,
    householdId,
    ts: Date.now(),
  });

  for (const meta of room) {
    if (meta.ws.readyState === WebSocket.OPEN) {
      meta.ws.send(payload);
    }
  }
}

import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { isAllowedCorsOrigin } from './config/cors';
import { reapDeadSockets } from './socketHeartbeat';
import { broadcastUserSync, latestBatteryByUid, syncRooms, type ServerBatterySnapshot, type SyncClientEntry } from './socketRooms';
import { createRateLimiter, verifyFirebaseIdToken } from './security';
import type { ChatRequestPayload, GeminiChatBridge } from './geminiRoutes';

const geminiWsLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyPrefix: 'ws_gemini',
});

const MAX_MESSAGE_BYTES = 256 * 1024;
const MAX_SOCKETS = 200;
export const JOIN_DEADLINE_MS = 10_000;

export { broadcastUserSync, latestBatteryByUid, syncRooms };
export type { ServerBatterySnapshot, SyncClientEntry };

// In dev, Vite's HMR shares this server, so unknown upgrade paths are left for it.
export function attachWebSocketServer(httpServer: http.Server, chat: GeminiChatBridge, dev = false): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: MAX_MESSAGE_BYTES });
  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = (request.url ?? '').split('?')[0];
    if (pathname === '/ws/sync') {
      const origin = request.headers.origin;
      // Native clients send no Origin; a browser from an unknown site does.
      if ((origin && !isAllowedCorsOrigin(origin)) || wss.clients.size >= MAX_SOCKETS) {
        socket.destroy();
        return;
      }
      if ('setNoDelay' in socket && typeof socket.setNoDelay === 'function') {
        socket.setNoDelay(true);
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (!dev) {
      socket.destroy();
    }
  });

  const aliveSockets = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws) => {
    let joinedUid = '';
    let entry: SyncClientEntry | null = null;
    const cancelledChatIds = new Set<string>();
    aliveSockets.set(ws, true);
    const joinDeadline = setTimeout(() => {
      if (!joinedUid) ws.close(1008, 'Sign-in required');
    }, JOIN_DEADLINE_MS);

    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });

    const removeFromRoom = () => {
      if (joinedUid && entry) {
        const room = syncRooms.get(joinedUid);
        room?.delete(entry);
        if (room && room.size === 0) {
          syncRooms.delete(joinedUid);
          latestBatteryByUid.delete(joinedUid);
        }
        entry = null;
      }
    };

    ws.on('message', async (raw) => {
      aliveSockets.set(ws, true);
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          uid?: string; idToken?: string; token?: string;
          clientId?: string;
          opId?: string;
          scope?: string;
          action?: string;
          undoSnapshot?: unknown;
          timestampMs?: number;
          battery?: Partial<ServerBatterySnapshot>;
          requestId?: string;
          payload?: ChatRequestPayload;
        };
        if (msg.type === 'join' && typeof msg.uid === 'string' && msg.uid.length > 0 && msg.uid.length <= 128) {
          const token = typeof msg.idToken === 'string' ? msg.idToken : typeof msg.token === 'string' ? msg.token : '';
          if (!token) {
            ws.send(JSON.stringify({ type: 'error', error: 'Authentication required to join room.' }));
            return;
          }
          try {
            const decoded = await verifyFirebaseIdToken(token);
            if (decoded.uid !== msg.uid) {
              ws.send(JSON.stringify({ type: 'error', error: 'UID mismatch for Firebase ID token.' }));
              return;
            }
          } catch {
            ws.send(JSON.stringify({ type: 'error', error: 'Invalid or expired Firebase ID token.' }));
            return;
          }
          if (ws.readyState !== WebSocket.OPEN) return;
          removeFromRoom();
          joinedUid = msg.uid;
          entry = { ws, clientId: String(msg.clientId ?? 'anon').slice(0, 64) };
          if (!syncRooms.has(joinedUid)) {
            syncRooms.set(joinedUid, new Set());
          }
          syncRooms.get(joinedUid)!.add(entry);
          ws.send(JSON.stringify({ type: 'joined', uid: joinedUid, peers: syncRooms.get(joinedUid)!.size }));
          const cachedBattery = latestBatteryByUid.get(joinedUid);
          if (cachedBattery) {
            ws.send(JSON.stringify({ type: 'battery', clientId: 'server_cache', battery: cachedBattery }));
          }
        } else if (msg.type === 'broadcast' && joinedUid && entry) {
          broadcastUserSync(
            joinedUid,
            {
              type: 'sync',
              opId: msg.opId ?? `ws_${Date.now().toString(36)}`,
              clientId: entry.clientId,
              scope: msg.scope ?? 'all',
              action: msg.action ?? 'update',
              undoSnapshot: msg.undoSnapshot,
              timestampMs: msg.timestampMs ?? Date.now(),
            },
            entry.clientId
          );
        } else if (msg.type === 'battery' && joinedUid && entry && msg.battery && typeof msg.battery === 'object') {
          const rawLvl = Number(msg.battery.levelPct);
          if (Number.isFinite(rawLvl)) {
            const snapshot: ServerBatterySnapshot = {
              levelPct: Math.max(0, Math.min(100, Math.round(rawLvl))),
              charging: Boolean(msg.battery.charging),
              chargeLimitPct: Math.max(
                60,
                Math.min(100, Math.round(Number(msg.battery.chargeLimitPct) || 90))
              ),
              updatedAtMs: Date.now(),
              deviceLabel: String(msg.battery.deviceLabel ?? 'الهاتف').trim().slice(0, 40) || 'الهاتف',
            };
            latestBatteryByUid.set(joinedUid, snapshot);
            broadcastUserSync(
              joinedUid,
              {
                type: 'battery',
                clientId: entry.clientId,
                battery: snapshot,
              },
              entry.clientId
            );
          }
        } else if (msg.type === 'gemini_chat_cancel' && joinedUid && typeof msg.requestId === 'string') {
          cancelledChatIds.add(msg.requestId);
        } else if (msg.type === 'gemini_chat' && typeof msg.requestId === 'string' && msg.payload?.message) {
          const reqId = msg.requestId;
          if (!joinedUid || !entry) {
            ws.send(JSON.stringify({ type: 'gemini_chat_error', requestId: reqId, error: 'يرجى تسجيل الدخول والمصادقة أولاً قبل استخدام المحادثة.' }));
            return;
          }
          const rl = geminiWsLimiter.check(joinedUid);
          if (!rl.allowed) {
            ws.send(JSON.stringify({ type: 'gemini_chat_error', requestId: reqId, error: `تم تجاوز الحد المسموح للطلبات. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.` }));
            return;
          }
          cancelledChatIds.delete(reqId);
          void chat.executeGeminiChatStream(
            msg.payload,
            (evt) => {
              if (ws.readyState !== WebSocket.OPEN || cancelledChatIds.has(reqId)) return;
              ws.send(JSON.stringify({ ...evt, type: `gemini_chat_${evt.type}`, requestId: reqId }));
            },
            () => ws.readyState !== WebSocket.OPEN || cancelledChatIds.has(reqId),
            joinedUid
          )
            .catch((err: unknown) => {
              if (ws.readyState === WebSocket.OPEN && !cancelledChatIds.has(reqId)) {
                ws.send(
                  JSON.stringify({
                    type: 'gemini_chat_error',
                    requestId: reqId,
                    error: chat.formatErrorAr(err),
                  })
                );
              }
            })
            .finally(() => {
              cancelledChatIds.delete(reqId);
            });
        } else if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // ignore malformed WS payload
      }
    });

    ws.on('close', () => {
      clearTimeout(joinDeadline);
      cancelledChatIds.clear();
      removeFromRoom();
    });
    ws.on('error', () => {
      cancelledChatIds.clear();
      removeFromRoom();
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    });
  });

  reapDeadSockets(wss, aliveSockets);
  return wss;
}

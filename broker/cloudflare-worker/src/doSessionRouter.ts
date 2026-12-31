import {
  decodeSpircFrame,
  encodeSpircFrame,
  SPIRC_ACK,
  SPIRC_CATCHUP,
  SPIRC_NACK,
} from './spirc_wire';
import {
  ACTION_DELETE_TOMBSTONE,
  ACTION_UPSERT,
  ClusterDoStorage,
  MAX_ENTITY_ID_LENGTH,
  MAX_PAYLOAD_BYTES,
} from './doStorage';

const ACTION_DISMISS_ALARM = 3;
const ACTION_BATTERY_TELEMETRY = 4;
const ACTION_FULL_SYNC_REQUEST = 5;
const ENTITY_ALARM = 5;
const MAX_SOCKETS_PER_ACCOUNT = 8;
/** Room for the frame's own fields around the largest payload. */
const MAX_FRAME_BYTES = MAX_PAYLOAD_BYTES + 4096;
/** Past this a frame is not even decoded, so one socket cannot make the broker parse and echo anything it likes. */
export const MAX_DECODE_BYTES = 2 * 1024 * 1024;
/** Longest ids a rejection echoes back. */
const MAX_ECHO_ID_LENGTH = 4096;
const MAX_ECHO_OP_ID_LENGTH = 256;

/** When the token behind this socket runs out; 0 when unknown. */
function socketExpiryMs(ws: WebSocket): number {
  return (ws.deserializeAttachment?.() as { expMs?: number } | null | undefined)?.expMs ?? 0;
}

/** Closes every expired socket on time, not on its next frame (which would be lost). Returns the next expiry. */
export function sweepExpired(sockets: WebSocket[], now = Date.now()): number {
  let next = 0;
  for (const ws of sockets) {
    if (closeIfExpired(ws, now)) continue;
    const expMs = socketExpiryMs(ws);
    if (expMs && (!next || expMs < next)) next = expMs;
  }
  return next;
}

/** An open socket must not outlive the ID token that opened it, or a disabled account stays connected. */
export function closeIfExpired(ws: WebSocket, now = Date.now()): boolean {
  const expMs = socketExpiryMs(ws);
  if (!expMs || expMs > now) return false;
  ws.close(1008, 'Token expired'); // clients reconnect with a fresh token
  return true;
}

/** Accepts a WebSocket upgrade request into the Durable Object hibernation pool. */
export function handleWebSocketUpgrade(ctx: DurableObjectState, selectedProtocol?: string, expMs = 0): Response {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  const open = ctx.getWebSockets();
  // Close surplus sockets, not the new one: the newcomer is usually a device reconnecting.
  for (const stale of open.slice(0, Math.max(0, open.length - MAX_SOCKETS_PER_ACCOUNT + 1))) {
    stale.close(1013, 'Too many connections');
  }
  ctx.acceptWebSocket(server);
  if (expMs > 0) server.serializeAttachment({ expMs });
  const headers = selectedProtocol ? { 'Sec-WebSocket-Protocol': selectedProtocol } : undefined;
  return new Response(null, { status: 101, webSocket: client, headers });
}

/**
 * Tells the sender its write will never be stored, so it stops replaying it. An empty-payload NACK: every client
 * already drops the matching op on one. The reason travels in clientId, which a NACK reader ignores.
 */
function rejectFrame(ws: WebSocket, frame: ReturnType<typeof decodeSpircFrame>, reason: string): void {
  if (frame.entityId.length > MAX_ECHO_ID_LENGTH || frame.opId.length > MAX_ECHO_OP_ID_LENGTH) return;
  ws.send(
    encodeSpircFrame({
      version: 2,
      action: SPIRC_NACK,
      entityKind: frame.entityKind,
      entityId: frame.entityId,
      clientId: reason,
      opId: frame.opId,
      lamportSeq: frame.lamportSeq,
      timestampMs: Date.now(),
      deleted: false,
      payload: new Uint8Array(0),
    })
  );
}

/** Routes incoming WebSocket messages: catchup, full sync, LWW writes, ACKs, and peer broadcast. */
export function routeWebSocketMessage(
  ctx: DurableObjectState,
  storage: ClusterDoStorage,
  ws: WebSocket,
  message: string | ArrayBuffer
): void {
  if (closeIfExpired(ws)) return;
  if (typeof message === 'string') {
    if (message === 'ping') ws.send('pong');
    return;
  }

  // No reply and no close: a close would have an older client reconnect and resend at once.
  if (message.byteLength > MAX_DECODE_BYTES) return;
  const bytes = new Uint8Array(message);
  let frame: ReturnType<typeof decodeSpircFrame>;
  try {
    frame = decodeSpircFrame(bytes);
  } catch {
    ws.close(1003, 'Malformed frame');
    return;
  }
  const tooLarge = message.byteLength > MAX_FRAME_BYTES || (frame.payload?.length ?? 0) > MAX_PAYLOAD_BYTES;
  if (tooLarge || frame.entityId.length > MAX_ENTITY_ID_LENGTH) {
    rejectFrame(ws, frame, tooLarge ? 'reject:too_large' : 'reject:id_too_long');
    return;
  }

  if (frame.action === SPIRC_CATCHUP) {
    const rows = storage.getCatchupRows(frame.serverSeq ?? 0);
    for (const r of rows) ws.send(encodeSpircFrame(storage.rowToFrame(r, 'catchup', true)));
    return;
  }

  if (frame.action === ACTION_FULL_SYNC_REQUEST) {
    const rows = storage.getAllRows();
    for (const r of rows) {
      ws.send(encodeSpircFrame(storage.rowToFrame(r, 'sync_snapshot', false)));
    }
    return;
  }

  const isTransientAlarm =
    frame.entityKind === ENTITY_ALARM ||
    frame.entityId === 'alarm_trigger' ||
    frame.action === ACTION_DISMISS_ALARM;

  let live = frame;
  if (!isTransientAlarm && (frame.action === ACTION_UPSERT || frame.action === ACTION_DELETE_TOMBSTONE)) {
    if (frame.entityId && !storage.hasRoomFor(frame.entityId)) return;
    const result = storage.applyFrame(frame);
    if (!result.accepted) {
      // v2 clients learn who won; v1 clients keep the legacy silent drop.
      if (frame.version >= 2) {
        ws.send(
          encodeSpircFrame({
            version: 2,
            action: SPIRC_NACK,
            entityKind: frame.entityKind,
            entityId: frame.entityId,
            clientId: result.winner.clientId,
            opId: frame.opId,
            lamportSeq: result.winner.lamportSeq,
            timestampMs: result.winner.timestampMs,
            deleted: false,
            payload: encodeSpircFrame(result.winner),
          })
        );
      }
      return;
    }
    live = { ...result.frame, serverSeq: result.serverSeq };
    if (frame.version >= 2) {
      ws.send(
        encodeSpircFrame({
          version: 2,
          action: SPIRC_ACK,
          entityKind: frame.entityKind,
          entityId: frame.entityId,
          clientId: frame.clientId,
          opId: frame.opId,
          lamportSeq: frame.lamportSeq,
          timestampMs: Date.now(),
          deleted: false,
          payload: new Uint8Array(0),
          serverSeq: result.serverSeq,
        })
      );
    }
  }

  // Broadcast binary Protobuf frame (<100 bytes) to all peer devices in the cluster
  if (
    frame.action === ACTION_UPSERT ||
    frame.action === ACTION_DELETE_TOMBSTONE ||
    frame.action === ACTION_DISMISS_ALARM ||
    frame.action === ACTION_BATTERY_TELEMETRY
  ) {
    // Stored frames carry their server_seq so peers advance lastServerSeq live (no re-fetch on reconnect).
    const out = live.serverSeq && live !== frame ? encodeSpircFrame(live) : bytes;
    for (const peer of ctx.getWebSockets()) {
      if (peer !== ws && !closeIfExpired(peer)) {
        try {
          peer.send(out);
        } catch {
          // Peer disconnected
        }
      }
    }
  }
}

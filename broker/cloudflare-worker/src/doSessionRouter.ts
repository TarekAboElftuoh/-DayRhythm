import {
  decodeSpircFrame,
  encodeSpircFrame,
  SPIRC_ACK,
  SPIRC_CATCHUP,
  SPIRC_NACK,
} from './spirc_wire';
import { ACTION_DELETE_TOMBSTONE, ACTION_UPSERT, ClusterDoStorage } from './doStorage';

const ACTION_DISMISS_ALARM = 3;
const ACTION_BATTERY_TELEMETRY = 4;
const ACTION_FULL_SYNC_REQUEST = 5;
const ENTITY_ALARM = 5;

/** Accepts a WebSocket upgrade request into the Durable Object hibernation pool. */
export function handleWebSocketUpgrade(ctx: DurableObjectState, selectedProtocol?: string): Response {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  ctx.acceptWebSocket(server);
  const headers = selectedProtocol ? { 'Sec-WebSocket-Protocol': selectedProtocol } : undefined;
  return new Response(null, { status: 101, webSocket: client, headers });
}

/** Routes incoming WebSocket messages: catchup, full sync, LWW writes, ACKs, and peer broadcast. */
export function routeWebSocketMessage(
  ctx: DurableObjectState,
  storage: ClusterDoStorage,
  ws: WebSocket,
  message: string | ArrayBuffer
): void {
  if (typeof message === 'string') {
    if (message === 'ping') ws.send('pong');
    return;
  }

  const bytes = new Uint8Array(message);
  const frame = decodeSpircFrame(bytes);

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

  let liveServerSeq = 0;
  if (!isTransientAlarm && (frame.action === ACTION_UPSERT || frame.action === ACTION_DELETE_TOMBSTONE)) {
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
    liveServerSeq = result.serverSeq;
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
    const out = liveServerSeq > 0 ? encodeSpircFrame({ ...frame, serverSeq: liveServerSeq }) : bytes;
    for (const peer of ctx.getWebSockets()) {
      if (peer !== ws) {
        try {
          peer.send(out);
        } catch {
          // Peer disconnected
        }
      }
    }
  }
}

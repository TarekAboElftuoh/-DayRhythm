import {
  SpircFrame,
  encodeSpircFrame,
  decodeSpircFrame,
  SPIRC_ACTION,
  SPIRC_ENTITY,
  SPIRC_ENTITY_KIND_BY_NAME,
  buildEntityId,
  parseEntityId,
  textEncoder,
  textDecoder,
  type SpircEntityName,
} from './codec';
import { persistToNativeSqlite } from './sqlite';
import { EntityVersionMap, OpIdRing, createHlc, createOpId } from './hlc';

export const SPIRC_PONG_TIMEOUT_MS = 5_000;
export const SPIRC_MAX_BACKOFF_MS = 10_000;

const lastSeqKey = (uid: string) => `dayrhythm_spirc_last_server_seq_${uid}`;
const pendingKey = (uid: string) => `dayrhythm_spirc_pending_ops_${uid}`;

function readStore(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}
function writeStore(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // ignore quota / unavailable storage
  }
}

/** A v2 entity write awaiting ACK. Replayed verbatim (same opId + HLC) on reconnect; one per entity (LWW). */
export interface PendingEntityOp {
  entityId: string;
  entityKind: number;
  opId: string;
  hlc: number;
  timestampMs: number;
  deleted: boolean;
  payloadJson: string;
}

export interface SpircClusterHandle {
  isOpen: () => boolean;
  /** v2 single-entity write (obj = null deletes). Queued until ACKed; true when sent on an open socket. */
  sendEntity: (name: SpircEntityName, id: string, obj: unknown) => boolean;
  sendJsonState: (entityId: string, entityKind: number, action: number, payloadObj: unknown) => boolean;
  sendDismissAlarm: (alertId?: string, action?: string, extra?: Record<string, unknown>) => boolean;
  close: () => void;
}

export function connectSpircCluster(
  workerBaseUrl: string,
  uid: string,
  clientId: string,
  onRemoteState: (entityId: string, entityKind: number, payload: Record<string, unknown>, frame: SpircFrame) => void
): SpircClusterHandle {
  let ws: WebSocket | null = null;
  let closed = false;
  let lamportSeq = Date.now();
  let retryMs = 1500;
  let retryTimer: number | null = null;
  let pingTimer: number | null = null;
  let pongTimeoutTimer: number | null = null;

  // v2 entity protocol state
  const hlc = createHlc();
  const versions = new EntityVersionMap();
  const opRing = new OpIdRing();
  const pending = new Map<string, PendingEntityOp>();
  let lastServerSeq = Number(readStore(lastSeqKey(uid)) || 0) || 0;
  try {
    const raw = readStore(pendingKey(uid));
    const list = raw ? (JSON.parse(raw) as PendingEntityOp[]) : [];
    if (Array.isArray(list)) for (const op of list) if (op?.entityId && op.opId) pending.set(op.entityId, op);
  } catch {
    // ignore corrupt queue
  }
  const savePending = () => writeStore(pendingKey(uid), JSON.stringify([...pending.values()]));
  const advanceServerSeq = (seq: number) => {
    if (seq > lastServerSeq) {
      lastServerSeq = seq;
      writeStore(lastSeqKey(uid), String(seq));
    }
  };
  const transmit = (op: PendingEntityOp): boolean => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    const bytes = encodeSpircFrame({
      version: 2,
      action: op.deleted ? SPIRC_ACTION.DELETE_TOMBSTONE : SPIRC_ACTION.UPSERT,
      entityKind: op.entityKind,
      entityId: op.entityId,
      clientId,
      opId: op.opId,
      lamportSeq: op.hlc,
      timestampMs: op.timestampMs,
      deleted: op.deleted,
      payload: op.deleted ? new Uint8Array(0) : textEncoder.encode(op.payloadJson),
    });
    ws.send(bytes.buffer as ArrayBuffer);
    return true;
  };

  /** Inbound v2 entity frame (live, CATCHUP row, or NACK winner): HLC merge, stale reject, then deliver. */
  const handleEntityFrame = (frame: SpircFrame, skipDedupe = false) => {
    if (!skipDedupe && frame.opId && frame.opId !== 'catchup' && frame.opId !== 'sync_snapshot' && opRing.check(frame.opId)) return;
    hlc.recv(frame.lamportSeq);
    if (!versions.accept(frame.entityId, frame.lamportSeq, frame.clientId)) return;
    if (frame.clientId === clientId) return;
    const deleted = frame.deleted || frame.action === SPIRC_ACTION.DELETE_TOMBSTONE;
    let parsed: Record<string, unknown> = {};
    if (!deleted && frame.payload.length > 0) {
      parsed = JSON.parse(textDecoder.decode(frame.payload)) as Record<string, unknown>;
    }
    persistToNativeSqlite(frame.entityId, frame.entityKind, frame.lamportSeq, frame.clientId, frame.timestampMs, deleted, parsed);
    onRemoteState(frame.entityId, frame.entityKind, parsed, { ...frame, deleted });
  };

  const clearHeartbeat = () => {
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
    if (pongTimeoutTimer !== null) {
      window.clearTimeout(pongTimeoutTimer);
      pongTimeoutTimer = null;
    }
  };

  const toWsUrl = (base: string): string => {
    const clean = base.trim().replace(/\/+$/, '');
    const wsProto = clean.startsWith('https://')
      ? clean.replace(/^https:\/\//, 'wss://')
      : clean.startsWith('http://')
        ? clean.replace(/^http:\/\//, 'ws://')
        : clean.startsWith('ws://') || clean.startsWith('wss://')
          ? clean
          : `wss://${clean}`;
    return `${wsProto}/ws?uid=${encodeURIComponent(uid)}`;
  };

  /** Decode + dispatch one binary Spirc frame (own socket, or bytes forwarded by the native background service). */
  const processBinary = (buf: Uint8Array) => {
    try {
      const frame = decodeSpircFrame(buf);
      // v2 control frames go before the self-echo filter (ACK/NACK carry our own clientId).
      if (frame.action === SPIRC_ACTION.ACK) {
        if (pending.get(frame.entityId)?.opId === frame.opId) {
          pending.delete(frame.entityId);
          savePending();
        }
        return;
      }
      if (frame.action === SPIRC_ACTION.NACK) {
        if (pending.get(frame.entityId)?.opId === frame.opId) {
          pending.delete(frame.entityId);
          savePending();
        }
        if (frame.payload.length > 0) {
          const winner = decodeSpircFrame(frame.payload);
          if (winner.serverSeq) advanceServerSeq(winner.serverSeq);
          handleEntityFrame({ ...winner, opId: 'nack' }, true);
        }
        return;
      }
      if (frame.serverSeq) advanceServerSeq(frame.serverSeq);
      if (parseEntityId(frame.entityId)) {
        handleEntityFrame(frame);
        return;
      }
      if (frame.clientId === clientId) return;
      if (frame.lamportSeq > lamportSeq) lamportSeq = frame.lamportSeq;
      const isTransientSignal =
        frame.action === SPIRC_ACTION.DISMISS_ALARM ||
        frame.action === SPIRC_ACTION.BATTERY_TELEMETRY ||
        frame.entityKind === SPIRC_ENTITY.ALARM;
      if (frame.payload.length > 0) {
        const parsed = JSON.parse(textDecoder.decode(frame.payload)) as Record<string, unknown>;
        if (!isTransientSignal) {
          persistToNativeSqlite(
            frame.entityId,
            frame.entityKind,
            frame.lamportSeq,
            frame.clientId,
            frame.timestampMs,
            frame.deleted,
            parsed
          );
        }
        onRemoteState(frame.entityId, frame.entityKind, parsed, frame);
      } else if (frame.action === SPIRC_ACTION.DISMISS_ALARM) {
        onRemoteState(frame.entityId || 'alarm_dismiss', frame.entityKind || SPIRC_ENTITY.ALARM, {}, frame);
      }
    } catch {
      // ignore malformed wire frame
    }
  };

  const connect = () => {
    if (closed || !workerBaseUrl || !uid) return;
    try {
      ws = new WebSocket(toWsUrl(workerBaseUrl));
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        retryMs = 1500;
        clearHeartbeat();
        pingTimer = window.setInterval(() => {
          if (!ws || ws.readyState !== WebSocket.OPEN) return;
          try {
            ws.send('ping');
            if (pongTimeoutTimer !== null) window.clearTimeout(pongTimeoutTimer);
            pongTimeoutTimer = window.setTimeout(() => {
              pongTimeoutTimer = null;
              try {
                ws?.close();
              } catch {
                // ignore
              }
            }, SPIRC_PONG_TIMEOUT_MS);
          } catch {
            // ignore
          }
        }, 20_000);
        // v2: ask only for rows newer than our persisted cursor, then replay un-ACKed writes verbatim.
        const req = encodeSpircFrame({
          version: 2,
          action: SPIRC_ACTION.CATCHUP,
          entityKind: 0,
          entityId: '',
          clientId,
          opId: `catchup_${Date.now()}`,
          lamportSeq: 0,
          timestampMs: Date.now(),
          deleted: false,
          payload: new Uint8Array(0),
          serverSeq: lastServerSeq,
        });
        ws?.send(req.buffer as ArrayBuffer);
        for (const op of [...pending.values()].sort((x, y) => x.hlc - y.hlc)) transmit(op);
      };
      ws.onmessage = (ev) => {
        if (pongTimeoutTimer !== null) {
          window.clearTimeout(pongTimeoutTimer);
          pongTimeoutTimer = null;
        }
        if (!(ev.data instanceof ArrayBuffer)) return;
        processBinary(new Uint8Array(ev.data));
      };
      ws.onclose = () => {
        clearHeartbeat();
        if (ws) {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
        }
        ws = null;
        if (!closed && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          if (retryTimer !== null) window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(connect, retryMs);
          retryMs = Math.min(SPIRC_MAX_BACKOFF_MS, retryMs * 2);
        }
      };
      ws.onerror = () => {
        clearHeartbeat();
        ws?.close();
      };
    } catch {
      // ignore socket errors
    }
  };

  // Resume (network back / tab visible): drop pending backoff and reconnect now if the socket is dead.
  const resume = () => {
    if (closed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    retryMs = 1500;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    connect();
  };
  const onVisibility = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') resume();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', onVisibility);
  }

  // Native background service (Android) forwards raw frames here while the WebView is alive.
  const onNativeFrame = (ev: Event) => {
    try {
      const b64 = (ev as CustomEvent<unknown>).detail;
      if (typeof b64 !== 'string' || !b64) return;
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      processBinary(bytes);
    } catch {
      // ignore malformed native frame
    }
  };
  if (typeof window !== 'undefined') window.addEventListener('dayrhythm:spirc-frame', onNativeFrame);

  connect();

  return {
    isOpen: () => ws !== null && ws.readyState === WebSocket.OPEN,
    sendJsonState: (entityId, entityKind, action, payloadObj) => {
      lamportSeq = Math.max(lamportSeq + 1, Date.now());
      const jsonBytes = textEncoder.encode(JSON.stringify(payloadObj ?? {}));
      const isTransientSignal =
        action === SPIRC_ACTION.DISMISS_ALARM ||
        action === SPIRC_ACTION.BATTERY_TELEMETRY ||
        entityKind === SPIRC_ENTITY.ALARM;
      if (!isTransientSignal) {
        persistToNativeSqlite(entityId, entityKind, lamportSeq, clientId, Date.now(), false, payloadObj);
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      const bytes = encodeSpircFrame({
        version: 1,
        action,
        entityKind,
        entityId,
        clientId,
        opId: `op_${lamportSeq.toString(36)}`,
        lamportSeq,
        timestampMs: Date.now(),
        deleted: false,
        payload: jsonBytes,
      });
      ws.send(bytes.buffer as ArrayBuffer);
      return true;
    },
    sendEntity: (name, id, obj) => {
      const entityId = buildEntityId(name, id);
      const stamp = hlc.tick();
      const deleted = obj === null || obj === undefined;
      const op: PendingEntityOp = {
        entityId,
        entityKind: SPIRC_ENTITY_KIND_BY_NAME[name],
        opId: createOpId(clientId, stamp),
        hlc: stamp,
        timestampMs: Date.now(),
        deleted,
        payloadJson: deleted ? '{}' : JSON.stringify(obj),
      };
      versions.accept(entityId, stamp, clientId);
      pending.set(entityId, op);
      savePending();
      persistToNativeSqlite(entityId, op.entityKind, stamp, clientId, op.timestampMs, deleted, deleted ? {} : obj);
      return transmit(op);
    },
    sendDismissAlarm: (alertId = 'all', action = 'dismiss', extra) => {
      lamportSeq = Math.max(lamportSeq + 1, Date.now());
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      const now = Date.now();
      const jsonBytes = textEncoder.encode(
        JSON.stringify({
          alertId,
          action,
          clientId,
          dismissedBy: clientId,
          timestampMs: now,
          ...(extra || {}),
        })
      );
      const bytes = encodeSpircFrame({
        version: 1,
        action: SPIRC_ACTION.DISMISS_ALARM,
        entityKind: SPIRC_ENTITY.ALARM,
        entityId: 'alarm_dismiss',
        clientId,
        opId: `dism_${lamportSeq.toString(36)}`,
        lamportSeq,
        timestampMs: now,
        deleted: false,
        payload: jsonBytes,
      });
      ws.send(bytes.buffer as ArrayBuffer);
      return true;
    },
    close: () => {
      closed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', resume);
        window.removeEventListener('dayrhythm:spirc-frame', onNativeFrame);
        document.removeEventListener('visibilitychange', onVisibility);
      }
      clearHeartbeat();
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
      ws = null;
    },
  };
}


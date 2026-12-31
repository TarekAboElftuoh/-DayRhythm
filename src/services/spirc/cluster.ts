import {
  SpircFrame,
  encodeSpircFrame,
  decodeSpircFrame,
  SPIRC_ACTION,
  SPIRC_ENTITY,
  SPIRC_ENTITY_KIND_BY_NAME,
  buildEntityId,
  parseEntityId,
  isTransient,
  textEncoder,
  textDecoder,
  type SpircEntityName,
} from './codec';
import { createApplyCursor } from './applyCursor';
import { EntityVersionMap, OpIdRing, clampFutureStamp, createHlc, createOpId, stampToMs } from './hlc';
import { createSpircQueueStore, type PendingEntityOp } from './pendingQueue';
import { spircBrokerHost, type SpircAuthToken } from './wsAuth';
import { createSpircTransport, SPIRC_MAX_BACKOFF_MS, SPIRC_PONG_TIMEOUT_MS } from './wsTransport';

export { SPIRC_MAX_BACKOFF_MS, SPIRC_PONG_TIMEOUT_MS, type PendingEntityOp };

export interface SpircClusterHandle {
  isOpen: () => boolean;
  /** v2 single-entity write (obj = null deletes). Queued until ACKed; true when sent on an open socket. */
  sendEntity: (name: SpircEntityName, id: string, obj: unknown) => boolean;
  sendJsonState: (entityId: string, entityKind: number, action: number, payloadObj: unknown) => boolean;
  sendDismissAlarm: (alertId?: string, action?: string, extra?: Record<string, unknown>) => boolean;
  close: () => void;
  /** Inbound frames that failed to decode or apply. */
  applyFailures: () => number;
}

export function connectSpircCluster(
  workerBaseUrl: string,
  uid: string,
  clientId: string,
  onRemoteState: (entityId: string, entityKind: number, payload: Record<string, unknown>, frame: SpircFrame) => void,
  replayFromStart = false,
  authToken?: SpircAuthToken,
  canSaveCursor?: () => boolean,
): SpircClusterHandle {
  let lamportSeq = Date.now();
  const hlc = createHlc();
  const versions = new EntityVersionMap();
  const opRing = new OpIdRing();
  const store = createSpircQueueStore(uid, { brokerHost: spircBrokerHost(workerBaseUrl), replayFromStart, canSaveCursor });
  // Un-ACKed edits outlive a restart, so their versions must too, or an older catch-up row replaces them.
  for (const op of store.sortedPending()) if (versions.accept(op.entityId, op.hlc, clientId)) hlc.recv(op.hlc);
  /** Replaying from zero means this device has nothing yet, so its own earlier rows count too. */
  const fromZero = store.getLastServerSeq() === 0;
  const cursor = createApplyCursor(store.advanceServerSeq);
  const isOwnEcho = (frame: SpircFrame) => frame.clientId === clientId &&
    !(fromZero && (frame.opId === 'catchup' || frame.opId === 'sync_snapshot'));

  const encodeOp = (op: PendingEntityOp): Uint8Array =>
    encodeSpircFrame({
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

  /** Inbound v2 entity frame (live, CATCHUP row, or NACK winner): HLC merge, stale reject, then deliver. */
  const handleEntityFrame = (frame: SpircFrame, skipDedupe = false) => {
    const opId = skipDedupe || frame.opId === 'catchup' || frame.opId === 'sync_snapshot' ? '' : frame.opId;
    if (opId && opRing.has(opId)) return;
    hlc.recv(frame.lamportSeq);
    if (versions.isStale(frame.entityId, frame.lamportSeq, frame.clientId)) return;
    if (!isOwnEcho(frame)) {
      const deleted = frame.deleted || frame.action === SPIRC_ACTION.DELETE_TOMBSTONE;
      let parsed: Record<string, unknown> = {};
      if (!deleted && frame.payload.length > 0) {
        parsed = JSON.parse(textDecoder.decode(frame.payload)) as Record<string, unknown>;
      }
      store.persistSqlite(frame.entityId, frame.entityKind, frame.lamportSeq, frame.clientId, frame.timestampMs, deleted, parsed);
      onRemoteState(frame.entityId, frame.entityKind, parsed, { ...frame, deleted });
    }
    // Recorded only after a successful apply, so a redelivery of a failed frame is not dropped.
    versions.accept(frame.entityId, frame.lamportSeq, frame.clientId);
    opRing.check(opId);
  };

  /** Non-entity frame: shared state (v1) or a transient signal. */
  const handleStateFrame = (frame: SpircFrame) => {
    if (isOwnEcho(frame)) return;
    lamportSeq = Math.max(lamportSeq, stampToMs(frame.lamportSeq));
    if (frame.payload.length > 0) {
      const parsed = JSON.parse(textDecoder.decode(frame.payload)) as Record<string, unknown>;
      if (!isTransient(frame.action, frame.entityKind)) {
        store.persistSqlite(frame.entityId, frame.entityKind, frame.lamportSeq, frame.clientId, frame.timestampMs, frame.deleted, parsed);
      }
      onRemoteState(frame.entityId, frame.entityKind, parsed, frame);
    } else if (frame.action === SPIRC_ACTION.DISMISS_ALARM) {
      onRemoteState(frame.entityId || 'alarm_dismiss', frame.entityKind || SPIRC_ENTITY.ALARM, {}, frame);
    }
  };

  /** Applies one frame; the cursor moves only on success. False = keep it for a redelivery. */
  const applyGuarded = (frame: SpircFrame, apply: () => void): boolean => {
    try {
      apply();
    } catch {
      return cursor.failed(frame.entityId, frame.serverSeq);
    }
    cursor.applied(frame.entityId, frame.serverSeq);
    return true;
  };

  /** Decode + dispatch one binary Spirc frame (own socket, or bytes forwarded by the native background service). */
  const processBinary = (buf: Uint8Array, forwarded = false) => {
    try {
      const raw = decodeSpircFrame(buf);
      const frame = { ...raw, lamportSeq: clampFutureStamp(raw.lamportSeq) };
      // The native socket can be ahead of ours: its rows apply, but only our own catch-up moves the cursor.
      if (forwarded) frame.serverSeq = undefined;
      // v2 control frames go before the self-echo filter (ACK/NACK carry our own clientId).
      if (frame.action === SPIRC_ACTION.ACK) {
        store.ackOp(frame.entityId, frame.opId);
        return;
      }
      if (frame.action === SPIRC_ACTION.NACK) {
        const winner = frame.payload.length > 0 ? decodeSpircFrame(frame.payload) : null;
        // Un-ACKed until the winner applies: the replayed op earns the NACK again.
        if (!winner || applyGuarded(winner, () => handleEntityFrame({ ...winner, lamportSeq: clampFutureStamp(winner.lamportSeq), opId: 'nack' }, true))) {
          store.ackOp(frame.entityId, frame.opId);
        }
        return;
      }
      applyGuarded(frame, () => (parseEntityId(frame.entityId) ? handleEntityFrame(frame) : handleStateFrame(frame)));
    } catch {
      cursor.failed(''); // malformed wire frame: no serverSeq to hold, only counted
    }
  };

  const transport = createSpircTransport({
    workerBaseUrl,
    uid,
    authToken,
    onBinary: processBinary,
    onOpen: () => {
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
        serverSeq: store.getLastServerSeq(),
      });
      transport.sendBytes(req);
      for (const op of store.sortedPending()) transport.sendBytes(encodeOp(op));
    },
  });

  return {
    isOpen: transport.isOpen,
    sendJsonState: (entityId, entityKind, action, payloadObj) => {
      lamportSeq = Math.max(lamportSeq + 1, Date.now());
      const jsonBytes = textEncoder.encode(JSON.stringify(payloadObj ?? {}));
      if (!isTransient(action, entityKind)) {
        store.persistSqlite(entityId, entityKind, lamportSeq, clientId, Date.now(), false, payloadObj);
      }
      if (!transport.isOpen()) return false;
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
      return transport.sendBytes(bytes);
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
      store.setPending(op);
      store.persistSqlite(entityId, op.entityKind, stamp, clientId, op.timestampMs, deleted, deleted ? {} : obj);
      return transport.sendBytes(encodeOp(op));
    },
    sendDismissAlarm: (alertId = 'all', action = 'dismiss', extra) => {
      lamportSeq = Math.max(lamportSeq + 1, Date.now());
      if (!transport.isOpen()) return false;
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
      return transport.sendBytes(bytes);
    },
    close: transport.close,
    applyFailures: cursor.failureCount,
  };
}

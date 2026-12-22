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
import { EntityVersionMap, OpIdRing, createHlc, createOpId } from './hlc';
import { createSpircQueueStore, type PendingEntityOp } from './pendingQueue';
import {
  createSpircTransport,
  SPIRC_MAX_BACKOFF_MS,
  SPIRC_PONG_TIMEOUT_MS,
} from './wsTransport';

export { SPIRC_MAX_BACKOFF_MS, SPIRC_PONG_TIMEOUT_MS, type PendingEntityOp };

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
  onRemoteState: (entityId: string, entityKind: number, payload: Record<string, unknown>, frame: SpircFrame) => void,
  replayFromStart = false,
  authToken?: string,
): SpircClusterHandle {
  let lamportSeq = Date.now();
  const hlc = createHlc();
  const versions = new EntityVersionMap();
  const opRing = new OpIdRing();
  const store = createSpircQueueStore(uid, replayFromStart);
  const isOwnEcho = (frame: SpircFrame) => frame.clientId === clientId &&
    !(replayFromStart && (frame.opId === 'catchup' || frame.opId === 'sync_snapshot'));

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
    if (!skipDedupe && frame.opId && frame.opId !== 'catchup' && frame.opId !== 'sync_snapshot' && opRing.check(frame.opId)) return;
    hlc.recv(frame.lamportSeq);
    if (!versions.accept(frame.entityId, frame.lamportSeq, frame.clientId)) return;
    if (isOwnEcho(frame)) return;
    const deleted = frame.deleted || frame.action === SPIRC_ACTION.DELETE_TOMBSTONE;
    let parsed: Record<string, unknown> = {};
    if (!deleted && frame.payload.length > 0) {
      parsed = JSON.parse(textDecoder.decode(frame.payload)) as Record<string, unknown>;
    }
    store.persistSqlite(frame.entityId, frame.entityKind, frame.lamportSeq, frame.clientId, frame.timestampMs, deleted, parsed);
    onRemoteState(frame.entityId, frame.entityKind, parsed, { ...frame, deleted });
  };

  /** Decode + dispatch one binary Spirc frame (own socket, or bytes forwarded by the native background service). */
  const processBinary = (buf: Uint8Array) => {
    try {
      const frame = decodeSpircFrame(buf);
      // v2 control frames go before the self-echo filter (ACK/NACK carry our own clientId).
      if (frame.action === SPIRC_ACTION.ACK) {
        store.ackOp(frame.entityId, frame.opId);
        return;
      }
      if (frame.action === SPIRC_ACTION.NACK) {
        store.ackOp(frame.entityId, frame.opId);
        if (frame.payload.length > 0) {
          const winner = decodeSpircFrame(frame.payload);
          if (winner.serverSeq) store.advanceServerSeq(winner.serverSeq);
          handleEntityFrame({ ...winner, opId: 'nack' }, true);
        }
        return;
      }
      if (frame.serverSeq) store.advanceServerSeq(frame.serverSeq);
      if (parseEntityId(frame.entityId)) {
        handleEntityFrame(frame);
        return;
      }
      if (isOwnEcho(frame)) return;
      if (frame.lamportSeq > lamportSeq) lamportSeq = frame.lamportSeq;
      const isTransientSignal =
        frame.action === SPIRC_ACTION.DISMISS_ALARM ||
        frame.action === SPIRC_ACTION.BATTERY_TELEMETRY ||
        frame.entityKind === SPIRC_ENTITY.ALARM;
      if (frame.payload.length > 0) {
        const parsed = JSON.parse(textDecoder.decode(frame.payload)) as Record<string, unknown>;
        if (!isTransientSignal) {
          store.persistSqlite(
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
      const isTransientSignal =
        action === SPIRC_ACTION.DISMISS_ALARM ||
        action === SPIRC_ACTION.BATTERY_TELEMETRY ||
        entityKind === SPIRC_ENTITY.ALARM;
      if (!isTransientSignal) {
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
  };
}

import { SPIRC_ACTION, encodeSpircFrame, textEncoder } from './codec';
import type { PendingEntityOp, SpircQueueStore } from './pendingQueue';

/** Same limits as the broker (broker/cloudflare-worker/src/doStorage.ts). */
export const SPIRC_MAX_PAYLOAD_BYTES = 512 * 1024;
export const SPIRC_MAX_ENTITY_ID_LENGTH = 256;

/**
 * False for a write the broker would refuse. It is never sent or queued; the local copy stays, and the cloud
 * write path is separate from this socket.
 */
export function fitsSpircLimits(entityId: string, payloadBytes: number): boolean {
  if (payloadBytes <= SPIRC_MAX_PAYLOAD_BYTES && entityId.length <= SPIRC_MAX_ENTITY_ID_LENGTH) return true;
  console.warn(`[spirc] write over the size limit, not sent: ${entityId.slice(0, 64)} (${payloadBytes} bytes)`);
  return false;
}

const opPayload = (op: PendingEntityOp): Uint8Array =>
  op.deleted ? new Uint8Array(0) : textEncoder.encode(op.payloadJson);

export const encodeOp = (op: PendingEntityOp, clientId: string, payload = opPayload(op)): Uint8Array =>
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
    payload,
  });

/** Replays un-ACKed writes, discarding any that an older build queued over the limit. */
export function replayPending(store: SpircQueueStore, clientId: string, send: (bytes: Uint8Array) => boolean): void {
  for (const op of store.sortedPending()) {
    const payload = opPayload(op);
    if (fitsSpircLimits(op.entityId, payload.length)) send(encodeOp(op, clientId, payload));
    else store.ackOp(op.entityId, op.opId);
  }
}

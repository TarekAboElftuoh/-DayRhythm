import { persistToNativeSqlite } from './sqlite';

/**
 * One cursor per account and broker: sequence numbers mean nothing on another server. The `v2_` part drops older
 * cursors, which could be saved before their rows were applied. storage.ts clears this prefix on sign-out.
 */
export const serverSeqKey = (uid: string, brokerHost: string) => `dayrhythm_spirc_last_server_seq_v2_${brokerHost}_${uid}`;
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

export interface QueueStoreOptions {
  brokerHost: string;
  replayFromStart?: boolean;
  /** False while applied rows still sit in memory only: the cursor then moves but is not saved. */
  canSaveCursor?: () => boolean;
}

export interface SpircQueueStore {
  getLastServerSeq: () => number;
  advanceServerSeq: (seq: number) => void;
  setPending: (op: PendingEntityOp) => void;
  ackOp: (entityId: string, opId: string) => void;
  /** Forgets a queued write that a newer, unsendable one replaced. */
  supersede: (entityId: string, hlc: number) => void;
  sortedPending: () => PendingEntityOp[];
  persistSqlite: (
    entityId: string,
    entityKind: number,
    lamportSeq: number,
    clientId: string,
    timestampMs: number,
    deleted: boolean,
    payload: unknown
  ) => void;
}

function readPending(uid: string): Map<string, PendingEntityOp> {
  const ops = new Map<string, PendingEntityOp>();
  try {
    const raw = readStore(pendingKey(uid));
    const list = raw ? (JSON.parse(raw) as PendingEntityOp[]) : [];
    if (Array.isArray(list)) {
      for (const op of list) if (op?.entityId && op.opId) ops.set(op.entityId, op);
    }
  } catch {
    // ignore corrupt queue
  }
  return ops;
}

/** Manages persisted serverSeq cursor, LWW pending-op queue in localStorage, and native SQLite writes. */
export function createSpircQueueStore(uid: string, opts: QueueStoreOptions): SpircQueueStore {
  const { replayFromStart = false, canSaveCursor = () => true } = opts;
  const lastSeqKey = serverSeqKey(uid, opts.brokerHost);
  let storedServerSeq = Number(readStore(lastSeqKey) || 0) || 0;
  let lastServerSeq = replayFromStart ? 0 : storedServerSeq;
  const pending = readPending(uid);

  // Other tabs share the stored queue: change only this op there, never write the whole in-memory map.
  const updateStored = (change: (stored: Map<string, PendingEntityOp>) => void) => {
    const stored = readPending(uid);
    change(stored);
    writeStore(pendingKey(uid), JSON.stringify([...stored.values()]));
  };

  return {
    getLastServerSeq: () => lastServerSeq,
    advanceServerSeq: (seq) => {
      lastServerSeq = Math.max(lastServerSeq, seq);
      if (lastServerSeq > storedServerSeq && canSaveCursor()) {
        storedServerSeq = lastServerSeq;
        writeStore(lastSeqKey, String(lastServerSeq));
      }
    },
    setPending: (op) => {
      pending.set(op.entityId, op);
      updateStored((stored) => {
        if ((stored.get(op.entityId)?.hlc ?? 0) <= op.hlc) stored.set(op.entityId, op);
      });
    },
    ackOp: (entityId, opId) => {
      if (pending.get(entityId)?.opId !== opId) return;
      pending.delete(entityId);
      updateStored((stored) => {
        if (stored.get(entityId)?.opId === opId) stored.delete(entityId);
      });
    },
    supersede: (entityId, hlc) => {
      pending.delete(entityId);
      updateStored((stored) => {
        if ((stored.get(entityId)?.hlc ?? 0) <= hlc) stored.delete(entityId);
      });
    },
    sortedPending: () => [...pending.values()].sort((x, y) => x.hlc - y.hlc),
    persistSqlite: (entityId, entityKind, lamportSeq, clientId, timestampMs, deleted, payload) => {
      persistToNativeSqlite(entityId, entityKind, lamportSeq, clientId, timestampMs, deleted, payload);
    },
  };
}

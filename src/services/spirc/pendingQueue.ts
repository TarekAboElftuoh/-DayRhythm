import { persistToNativeSqlite } from './sqlite';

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

export interface SpircQueueStore {
  getLastServerSeq: () => number;
  advanceServerSeq: (seq: number) => void;
  setPending: (op: PendingEntityOp) => void;
  ackOp: (entityId: string, opId: string) => void;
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

/** Manages persisted serverSeq cursor, LWW pending-op queue in localStorage, and native SQLite writes. */
export function createSpircQueueStore(uid: string, replayFromStart = false): SpircQueueStore {
  const pending = new Map<string, PendingEntityOp>();
  let storedServerSeq = Number(readStore(lastSeqKey(uid)) || 0) || 0;
  let lastServerSeq = replayFromStart ? 0 : storedServerSeq;
  try {
    const raw = readStore(pendingKey(uid));
    const list = raw ? (JSON.parse(raw) as PendingEntityOp[]) : [];
    if (Array.isArray(list)) {
      for (const op of list) if (op?.entityId && op.opId) pending.set(op.entityId, op);
    }
  } catch {
    // ignore corrupt queue
  }

  const savePending = () => writeStore(pendingKey(uid), JSON.stringify([...pending.values()]));

  return {
    getLastServerSeq: () => lastServerSeq,
    advanceServerSeq: (seq) => {
      if (seq > lastServerSeq) {
        lastServerSeq = seq;
        if (seq > storedServerSeq) {
          storedServerSeq = seq;
          writeStore(lastSeqKey(uid), String(seq));
        }
      }
    },
    setPending: (op) => {
      pending.set(op.entityId, op);
      savePending();
    },
    ackOp: (entityId, opId) => {
      if (pending.get(entityId)?.opId === opId) {
        pending.delete(entityId);
        savePending();
      }
    },
    sortedPending: () => [...pending.values()].sort((x, y) => x.hlc - y.hlc),
    persistSqlite: (entityId, entityKind, lamportSeq, clientId, timestampMs, deleted, payload) => {
      persistToNativeSqlite(entityId, entityKind, lamportSeq, clientId, timestampMs, deleted, payload);
    },
  };
}

import { lamportWins, SpircFrame } from './spirc_wire';

export const ACTION_UPSERT = 1;
export const ACTION_DELETE_TOMBSTONE = 2;

export type EntityRow = {
  entity_id: string;
  entity_kind: number;
  lamport_seq: number;
  client_id: string;
  timestamp_ms: number;
  deleted: number;
  payload: ArrayBuffer;
  server_seq: number | null;
};

/** A clock may run this far ahead of the server; anything later is treated as wrong. */
export const MAX_CLOCK_SKEW_MS = 5 * 60_000;
export const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60_000;
const PURGE_INTERVAL_MS = 60 * 60_000;
export const MAX_ROWS_PER_ACCOUNT = 5_000;
export const MAX_PAYLOAD_BYTES = 512 * 1024;
export const MAX_ENTITY_ID_LENGTH = 256;
/** lamport_seq holds plain ms (v1) or ms * 1000 + counter (v2 HLC). No real ms value gets near this. */
const HLC_SCALE_MIN = 1e14;

const lamportScale = (seq: number) => (seq >= HLC_SCALE_MIN ? 1000 : 1);
/** Both scales on one axis, so a v1 write is comparable with a row that was stored on the v2 scale. */
const lamportRank = (seq: number) => (seq >= HLC_SCALE_MIN ? seq : seq * 1000);
const isFutureLamport = (seq: number, now: number) => seq >= (now + MAX_CLOCK_SKEW_MS + 1) * lamportScale(seq);

/** A stamp from a clock running ahead becomes server time, so it cannot beat every later edit. */
export function clampFutureStamps<T extends { lamportSeq: number; timestampMs: number }>(frame: T, now = Date.now()): T {
  const lamportSeq = isFutureLamport(frame.lamportSeq, now) ? now * lamportScale(frame.lamportSeq) : frame.lamportSeq;
  const timestampMs = frame.timestampMs > now + MAX_CLOCK_SKEW_MS ? now : frame.timestampMs;
  if (lamportSeq === frame.lamportSeq && timestampMs === frame.timestampMs) return frame;
  return { ...frame, lamportSeq, timestampMs };
}

export type ApplyResult = { accepted: true; serverSeq: number; frame: SpircFrame } | { accepted: false; winner: SpircFrame };

export interface ImportEntityInput {
  entityId: string;
  entityKind: number;
  lamportSeq: number;
  clientId: string;
  timestampMs: number;
  deleted?: boolean;
  payloadJson: string;
}

/** SQLite storage layer for a single ClusterDO instance. */
export class ClusterDoStorage {
  private ctx: DurableObjectState;
  private initialized = false;
  private lastPurgeAt = 0;

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
  }

  ensureSchema(): void {
    if (this.initialized) return;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS spirc_entities (
        entity_id TEXT PRIMARY KEY,
        entity_kind INTEGER NOT NULL,
        lamport_seq INTEGER NOT NULL,
        client_id TEXT NOT NULL,
        timestamp_ms INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0,
        payload BLOB NOT NULL
      );
    `);
    // v2: monotonic per-DO sequence for ACK / CATCHUP. Added in place so v1 tables keep working.
    const cols = [...this.ctx.storage.sql.exec<{ name: string }>('PRAGMA table_info(spirc_entities)')];
    if (!cols.some((c) => c.name === 'server_seq')) {
      this.ctx.storage.sql.exec('ALTER TABLE spirc_entities ADD COLUMN server_seq INTEGER');
      this.ctx.storage.sql.exec('UPDATE spirc_entities SET server_seq = rowid WHERE server_seq IS NULL');
    }
    this.ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS idx_spirc_server_seq ON spirc_entities(server_seq)');
    this.ctx.storage.sql.exec(
      'CREATE INDEX IF NOT EXISTS idx_spirc_tombstones ON spirc_entities(timestamp_ms) WHERE deleted = 1'
    );
    this.initialized = true;
  }

  rowToFrame(r: EntityRow, opId: string, withSeq: boolean): SpircFrame {
    return clampFutureStamps({
      version: 1,
      action: r.deleted === 1 ? ACTION_DELETE_TOMBSTONE : ACTION_UPSERT,
      entityKind: r.entity_kind,
      entityId: r.entity_id,
      clientId: r.client_id,
      opId,
      lamportSeq: r.lamport_seq,
      timestampMs: r.timestamp_ms,
      deleted: r.deleted === 1,
      payload: new Uint8Array(r.payload),
      ...(withSeq && r.server_seq ? { serverSeq: r.server_seq } : {}),
    });
  }

  /**
   * Drops deletions older than 90 days, at most once an hour. The newest row always stays: MAX(server_seq) is the
   * sequence source, and reusing a number would hide a new row from every client that already passed it.
   */
  private purgeTombstones(now: number): void {
    if (now - this.lastPurgeAt < PURGE_INTERVAL_MS) return;
    this.lastPurgeAt = now;
    this.ctx.storage.sql.exec(
      `DELETE FROM spirc_entities WHERE deleted = 1 AND timestamp_ms < ?
         AND server_seq < (SELECT MAX(server_seq) FROM spirc_entities)`,
      now - TOMBSTONE_TTL_MS
    );
  }

  /** False for a new entity once the account holds its limit; known entities can always be updated. */
  hasRoomFor(entityId: string): boolean {
    if ([...this.ctx.storage.sql.exec(`SELECT 1 FROM spirc_entities WHERE entity_id = ?`, entityId)].length) return true;
    const [{ total }] = [...this.ctx.storage.sql.exec<{ total: number }>('SELECT COUNT(*) AS total FROM spirc_entities')];
    return total < MAX_ROWS_PER_ACCOUNT;
  }

  /** Stores the frame if it wins. The returned frame carries the stamps that were stored: broadcast that one. */
  applyFrame(incoming: SpircFrame): ApplyResult {
    const now = Date.now();
    const frame = clampFutureStamps(incoming, now);
    if (!frame.entityId) return { accepted: true, serverSeq: 0, frame }; // Transient telemetry/dismiss without storage key
    const rows = [
      ...this.ctx.storage.sql.exec<EntityRow>(`SELECT * FROM spirc_entities WHERE entity_id = ?`, frame.entityId),
    ];
    if (rows.length > 0) {
      const existing = rows[0];
      // A row stored before the clamp existed may sit in the future: it loses to any real edit.
      const existingSeq = isFutureLamport(existing.lamport_seq, now) ? 0 : existing.lamport_seq;
      if (!lamportWins(lamportRank(existingSeq), existing.client_id, lamportRank(frame.lamportSeq), frame.clientId)) {
        return { accepted: false, winner: this.rowToFrame(existing, frame.opId, true) };
      }
    }
    const [{ next }] = [
      ...this.ctx.storage.sql.exec<{ next: number }>(`SELECT COALESCE(MAX(server_seq), 0) + 1 AS next FROM spirc_entities`),
    ];
    this.ctx.storage.sql.exec(
      `INSERT INTO spirc_entities (entity_id, entity_kind, lamport_seq, client_id, timestamp_ms, deleted, payload, server_seq)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(entity_id) DO UPDATE SET
         entity_kind = excluded.entity_kind,
         lamport_seq = excluded.lamport_seq,
         client_id = excluded.client_id,
         timestamp_ms = excluded.timestamp_ms,
         deleted = excluded.deleted,
         payload = excluded.payload,
         server_seq = excluded.server_seq`,
      frame.entityId,
      frame.entityKind,
      frame.lamportSeq,
      frame.clientId,
      frame.timestampMs,
      frame.deleted ? 1 : 0,
      frame.payload,
      next
    );
    this.purgeTombstones(now);
    return { accepted: true, serverSeq: next, frame };
  }

  importEntities(entities: ImportEntityInput[]): number {
    const enc = new TextEncoder();
    let imported = 0;
    for (const item of entities) {
      const won = this.applyFrame({
        version: 1,
        action: item.deleted ? ACTION_DELETE_TOMBSTONE : ACTION_UPSERT,
        entityKind: item.entityKind,
        entityId: item.entityId,
        clientId: item.clientId || 'migration',
        opId: `mig_${Date.now()}`,
        lamportSeq: item.lamportSeq || 1,
        timestampMs: item.timestampMs || Date.now(),
        deleted: !!item.deleted,
        payload: enc.encode(item.payloadJson),
      }).accepted;
      if (won) imported++;
    }
    return imported;
  }

  getCatchupRows(cursor: number): EntityRow[] {
    // A cursor above our newest row belongs to an earlier database: start over instead of sending nothing.
    const [{ top }] = [
      ...this.ctx.storage.sql.exec<{ top: number }>('SELECT COALESCE(MAX(server_seq), 0) AS top FROM spirc_entities'),
    ];
    const since = cursor > top ? 0 : cursor;
    return [
      ...this.ctx.storage.sql.exec<EntityRow>(
        `SELECT * FROM spirc_entities WHERE server_seq > ? ORDER BY server_seq ASC`,
        since
      ),
    ];
  }

  getAllRows(): EntityRow[] {
    return [...this.ctx.storage.sql.exec<EntityRow>(`SELECT * FROM spirc_entities`)];
  }

  exportState(): {
    count: number;
    entities: Array<{
      entityId: string;
      entityKind: number;
      lamportSeq: number;
      clientId: string;
      timestampMs: number;
      deleted: boolean;
      payloadJson: string;
    }>;
  } {
    const dec = new TextDecoder();
    const rows = this.getAllRows();
    return {
      count: rows.length,
      entities: rows.map((r) => ({
        entityId: r.entity_id,
        entityKind: r.entity_kind,
        lamportSeq: r.lamport_seq,
        clientId: r.client_id,
        timestampMs: r.timestamp_ms,
        deleted: r.deleted === 1,
        payloadJson: dec.decode(new Uint8Array(r.payload)),
      })),
    };
  }
}

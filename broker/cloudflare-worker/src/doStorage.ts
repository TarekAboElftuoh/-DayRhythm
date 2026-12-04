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

export type ApplyResult = { accepted: true; serverSeq: number } | { accepted: false; winner: SpircFrame };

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
    this.initialized = true;
  }

  rowToFrame(r: EntityRow, opId: string, withSeq: boolean): SpircFrame {
    return {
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
    };
  }

  applyFrame(frame: SpircFrame): ApplyResult {
    if (!frame.entityId) return { accepted: true, serverSeq: 0 }; // Transient telemetry/dismiss without storage key
    const rows = [
      ...this.ctx.storage.sql.exec<EntityRow>(`SELECT * FROM spirc_entities WHERE entity_id = ?`, frame.entityId),
    ];
    if (rows.length > 0) {
      const existing = rows[0];
      if (!lamportWins(existing.lamport_seq, existing.client_id, frame.lamportSeq, frame.clientId)) {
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
    return { accepted: true, serverSeq: next };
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

  getCatchupRows(since: number): EntityRow[] {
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

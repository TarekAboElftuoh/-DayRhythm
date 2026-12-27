import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { ClusterDoStorage, MAX_CLOCK_SKEW_MS, TOMBSTONE_TTL_MS } from './doStorage';
import type { SpircFrame } from './spirc_wire';

const NOW = 1_900_000_000_000;
const DAY = 86_400_000;
const YEAR = 365 * DAY;

function makeStorage(db = new DatabaseSync(':memory:')) {
  const exec = (q: string, ...b: unknown[]) => {
    const st = db.prepare(q);
    if (/^\s*(SELECT|PRAGMA)/i.test(q)) return st.all(...(b as never[]));
    st.run(...(b as never[]));
    return [];
  };
  const storage = new ClusterDoStorage({ storage: { sql: { exec } } } as never);
  storage.ensureSchema();
  const ids = () => (db.prepare('SELECT entity_id AS id FROM spirc_entities ORDER BY server_seq').all() as { id: string }[]).map((r) => r.id);
  return { storage, db, ids };
}

const frame = (over: Partial<SpircFrame>): SpircFrame => ({
  version: 2, action: over.deleted ? 2 : 1, entityKind: 6, entityId: 'habit:1', clientId: 'a', opId: 'o',
  lamportSeq: Date.now() * 1000, timestampMs: Date.now(), deleted: false, payload: new Uint8Array([123, 125]), ...over,
});

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); });
afterEach(() => { vi.useRealTimers(); });

describe('future clock clamp', () => {
  it('stores and returns server time for a stamp over 5 minutes ahead, on both scales', () => {
    const { storage } = makeStorage();
    for (const [entityId, scale] of [['habit:1', 1000], ['state_v3', 1]] as const) {
      const res = storage.applyFrame(frame({ entityId, lamportSeq: (NOW + YEAR) * scale, timestampMs: NOW + YEAR }));
      expect(res.accepted && [res.frame.lamportSeq, res.frame.timestampMs]).toEqual([NOW * scale, NOW]);
    }
    expect(storage.getAllRows().map((r) => r.timestamp_ms)).toEqual([NOW, NOW]);
  });

  it('leaves a stamp within 5 minutes alone', () => {
    const { storage } = makeStorage();
    const lamportSeq = (NOW + MAX_CLOCK_SKEW_MS) * 1000 + 999;
    const res = storage.applyFrame(frame({ lamportSeq, timestampMs: NOW + MAX_CLOCK_SKEW_MS }));
    expect(res.accepted && res.frame.lamportSeq).toBe(lamportSeq);
  });

  it('lets the next honest edit beat a wrong clock, also for a row stored before the clamp', () => {
    const { storage, db } = makeStorage();
    storage.applyFrame(frame({ clientId: 'bad', lamportSeq: (NOW + YEAR) * 1000 }));
    vi.setSystemTime(NOW + 1000);
    expect(storage.applyFrame(frame({ clientId: 'good' })).accepted).toBe(true);
    db.prepare('UPDATE spirc_entities SET lamport_seq = ?').run((NOW + YEAR) * 1000);
    expect(storage.applyFrame(frame({ clientId: 'good', lamportSeq: NOW * 1000 })).accepted).toBe(true);
  });
});

it('compares both stamp scales on one axis', () => {
  const { storage } = makeStorage();
  storage.applyFrame(frame({ entityId: 'state_v3', lamportSeq: NOW * 1000 }));
  expect(storage.applyFrame(frame({ entityId: 'state_v3', lamportSeq: NOW + 1000 })).accepted).toBe(true);
  expect(storage.applyFrame(frame({ entityId: 'state_v3', lamportSeq: NOW - 1000 })).accepted).toBe(false);
});

describe('tombstone purge', () => {
  it('drops tombstones over 90 days, keeps younger ones and live rows', () => {
    const { storage, ids } = makeStorage();
    storage.applyFrame(frame({ entityId: 'live' }));
    storage.applyFrame(frame({ entityId: 'old', deleted: true }));
    vi.setSystemTime(NOW + 2 * DAY);
    storage.applyFrame(frame({ entityId: 'young', deleted: true }));
    vi.setSystemTime(NOW + TOMBSTONE_TTL_MS + DAY);
    storage.applyFrame(frame({ entityId: 'new' }));
    expect(ids()).toEqual(['live', 'young', 'new']);
  });

  it('never reuses a sequence number, even when the newest row is an old tombstone', () => {
    const { storage, ids } = makeStorage();
    storage.applyFrame(frame({ entityId: 'live' }));
    storage.applyFrame(frame({ entityId: 'gone', deleted: true, timestampMs: NOW - TOMBSTONE_TTL_MS - DAY }));
    expect(ids()).toEqual(['live', 'gone']);
    vi.setSystemTime(NOW + DAY);
    const res = storage.applyFrame(frame({ entityId: 'next' }));
    expect(res.accepted && res.serverSeq).toBe(3);
    expect(ids()).toEqual(['live', 'next']);
  });
});

it('replays everything for a cursor from an earlier database', () => {
  const { storage } = makeStorage();
  storage.applyFrame(frame({ entityId: 'e1' }));
  storage.applyFrame(frame({ entityId: 'e2' }));
  expect(storage.getCatchupRows(1).map((r) => r.entity_id)).toEqual(['e2']);
  expect(storage.getCatchupRows(2)).toEqual([]);
  expect(storage.getCatchupRows(99).map((r) => r.entity_id)).toEqual(['e1', 'e2']);
});

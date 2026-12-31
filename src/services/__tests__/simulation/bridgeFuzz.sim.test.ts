import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isQuickAction, readQuickActionReceipts, QUICK_ACTION_RECEIPT_KEY } from '../../../app/androidQuickActionHelpers';
import { loadFromNativeSqlite } from '../../spirc/sqlite';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
});
afterEach(() => vi.unstubAllGlobals());

const junk: unknown[] = [null, undefined, 0, 1.5, '', 'x', [], [null], {}, { kind: 1 }, { kind: 'water', occurrenceKey: 5 },
  { kind: 'water', timestampMs: 'now' }, { action: {}, sessionId: [] }, { __proto__: null }];

describe('native payload fuzzing', () => {
  it.each(junk.map((row) => [row]))('never treats %j as a quick action', (row) => {
    expect(() => isQuickAction(row)).not.toThrow();
    expect(isQuickAction(row)).toBe(false);
  });

  it.each(['{', 'undefined', '', '5', '{"a":1}', 'null', '[1,null,"ok"]'])('a corrupt receipt list %j cannot block actions', (raw) => {
    mem.set(QUICK_ACTION_RECEIPT_KEY, raw);
    expect(() => readQuickActionReceipts()).not.toThrow();
    expect(readQuickActionReceipts().every((id) => typeof id === 'string')).toBe(true);
  });

  it.each(['', '{', '{}', 'null', '[null]', '[5]', '[{}]', '[{"entityId":"a","payloadJson":"{"}]'])('native SQLite reply %j yields clean rows', (raw) => {
    vi.stubGlobal('window', { DayRhythmNative: { sqliteLoadAll: () => raw } });
    const rows = loadFromNativeSqlite();
    expect(rows.every((r) => r.entityId && typeof r.payload === 'object')).toBe(true);
  });
});

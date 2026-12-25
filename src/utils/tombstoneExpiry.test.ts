import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadDeletedMedicationIds, medSyncFields, MEDS_DELETED_AT_STORAGE_KEY, MEDS_DELETED_IDS_STORAGE_KEY,
} from '../hooks/medications/storage';
import { sanitizeRhythmPayload } from '../firebase/habitSanitizers';
import { ENTITY_TOMBSTONES_STORAGE_KEY, getEntityTombstoneTs, recordEntityTombstone, TOMBSTONE_TTL_MS } from './entityTombstones';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 25);
const mem = new Map<string, string>();
const setItem = vi.fn((k: string, v: string) => { mem.set(k, v); });
const ids = Array.from({ length: 150 }, (_, i) => `m${i}`);

beforeEach(() => {
  mem.clear();
  setItem.mockClear();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('entity tombstones expire by age', () => {
  it('keeps more than 100 recent deletes and prunes those past 90 days', () => {
    mem.set(ENTITY_TOMBSTONES_STORAGE_KEY, JSON.stringify({ habit: { old: NOW - TOMBSTONE_TTL_MS - DAY } }));
    expect(getEntityTombstoneTs('habit', 'old')).toBeUndefined();
    for (const id of ids) recordEntityTombstone('habit', id, NOW - 89 * DAY);
    const saved = JSON.parse(mem.get(ENTITY_TOMBSTONES_STORAGE_KEY)!).habit;
    expect(Object.keys(saved)).toHaveLength(150);
    expect(saved.old).toBeUndefined();
  });
});

describe('deleted medication ids expire by age', () => {
  it('keeps more than 100 ids, and loading writes nothing', () => {
    mem.set(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(ids));
    expect(loadDeletedMedicationIds()).toHaveLength(150);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('starts the clock at sync time and drops an id after 90 days', () => {
    mem.set(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(['old']));
    medSyncFields(false);
    vi.setSystemTime(NOW + 60 * DAY);
    mem.set(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(['old', 'fresh']));
    expect(medSyncFields(false).deletedMedicationIds).toEqual(['old', 'fresh']);
    vi.setSystemTime(NOW + 91 * DAY);
    expect(medSyncFields(false).deletedMedicationIds).toEqual(['fresh']);
    expect(Object.keys(JSON.parse(mem.get(MEDS_DELETED_AT_STORAGE_KEY)!))).toEqual(['old', 'fresh']);
  });
});

describe('deleted medication id writers', () => {
  it('keep more than 100 ids through inbound payload sanitizing', () => {
    expect(sanitizeRhythmPayload({ deletedMedicationIds: ids } as unknown as Parameters<typeof sanitizeRhythmPayload>[0]).deletedMedicationIds).toHaveLength(150);
  });
});

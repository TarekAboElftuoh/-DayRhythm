// @vitest-environment happy-dom
/** A save cut short (partial JSON) or a bad row must never crash a load, invent items or be lost on the next write. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllPersonalLocalStorage, CREATIVE_STORAGE_KEY, HABITS_STORAGE_KEY, loadSavedCreativeActivities, loadSavedHabits,
  loadSavedMemories, MEMORIES_STORAGE_KEY, saveCoreStateSnapshot, STORAGE_KEY,
} from '../../../utils/appHelpers/storage';
import { loadSavedMedications, MEDS_STORAGE_KEY } from '../../../hooks/medications/storage';
import { loadTasks, LS_TASKS } from '../../../components/dashboard/dayTaskStore';
import { writeStorage } from '../../../utils/persistedSetter';
import { CORRUPT_COPY_PREFIX } from '../../../utils/corruptCopy';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const LISTS = [
  [HABITS_STORAGE_KEY, loadSavedHabits],
  [CREATIVE_STORAGE_KEY, loadSavedCreativeActivities],
  [MEDS_STORAGE_KEY, loadSavedMedications],
  [LS_TASKS, loadTasks],
] as const;
const cut = (rows: unknown) => JSON.stringify(rows).slice(0, -5);
const copy = (key: string) => localStorage.getItem(CORRUPT_COPY_PREFIX + key);

describe('partial JSON in localStorage', () => {
  it.each(LISTS)('%s loads empty without throwing and the next save keeps the unreadable text', (key, load) => {
    const broken = cut([{ id: 'x1', title: 'ثمين', name: 'ثمين' }]);
    localStorage.setItem(key, broken);
    expect(load()).toEqual([]);
    expect(localStorage.getItem(key)).toBe(broken);
    expect(copy(key)).toBeNull(); // loading writes nothing

    writeStorage(key, '[]');
    expect(copy(key)).toBe(broken);
    writeStorage(key, '{"later":1}');
    expect(copy(key)).toBe(broken);
  });

  it('copies nothing for readable values', () => {
    writeStorage(HABITS_STORAGE_KEY, '[]');
    writeStorage(HABITS_STORAGE_KEY, '[{"id":"h"}]');
    writeStorage('flag', '1');
    writeStorage('flag', '0');
    expect(Object.keys(localStorage).filter((k) => k.startsWith(CORRUPT_COPY_PREFIX))).toEqual([]);
  });

  it('the autosave keeps an unreadable state bundle before replacing it', () => {
    const broken = cut({ lifeProfile: { weightKg: 91 } });
    localStorage.setItem(STORAGE_KEY, broken);
    saveCoreStateSnapshot({ deviceSettings: {} });
    expect(copy(STORAGE_KEY)).toBe(broken);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).deviceSettings).toEqual({});
  });

  it('a corrupt state bundle does not stop the list copy', () => {
    localStorage.setItem(STORAGE_KEY, '{"listsOwnerUid":');
    localStorage.setItem(MEMORIES_STORAGE_KEY, '[{"id":');
    writeStorage(MEMORIES_STORAGE_KEY, '[]');
    expect(copy(MEMORIES_STORAGE_KEY)).toBe('[{"id":');
  });

  it('no room for the copy still revokes list ownership and saves the new value', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ listsOwnerUid: 'u1' }));
    localStorage.setItem(MEMORIES_STORAGE_KEY, '[{"id":');
    const real = localStorage.setItem.bind(localStorage);
    const read = localStorage.getItem.bind(localStorage);
    vi.stubGlobal('localStorage', {
      getItem: read,
      setItem: (k: string, v: string) => {
        if (k.startsWith(CORRUPT_COPY_PREFIX)) throw new DOMException('full', 'QuotaExceededError');
        real(k, v);
      },
    });
    writeStorage(MEMORIES_STORAGE_KEY, '[]');
    vi.unstubAllGlobals();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).listsOwnerUid).toBeUndefined();
    expect(localStorage.getItem(MEMORIES_STORAGE_KEY)).toBe('[]');
  });

  it('sign-out removes the copies too', () => {
    localStorage.setItem(MEMORIES_STORAGE_KEY, '[{"id":');
    writeStorage(MEMORIES_STORAGE_KEY, '[]');
    clearAllPersonalLocalStorage();
    expect(copy(MEMORIES_STORAGE_KEY)).toBeNull();
  });
});

describe('unreadable rows inside a readable list', () => {
  it.each([
    [HABITS_STORAGE_KEY, loadSavedHabits], [MEMORIES_STORAGE_KEY, loadSavedMemories],
    [CREATIVE_STORAGE_KEY, loadSavedCreativeActivities], [MEDS_STORAGE_KEY, loadSavedMedications],
  ] as const)('%s keeps the good row and invents none', (key, load) => {
    localStorage.setItem(key, JSON.stringify([null, 7, 'x', [], { id: 'ok1', title: 't', name: 'n', ruleText: 'r' }]));
    expect(load().map((row) => row.id)).toEqual(['ok1']);
  });
});

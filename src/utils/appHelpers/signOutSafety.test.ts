import { beforeEach, describe, expect, it, vi } from 'vitest';
import { markGuestDayData, mergeDayTasksById, takeGuestDayData } from '../../components/dashboard/dayTaskSync';
import { SCHEMA_VERSION } from '../schemaMigration';
import { clearAllPersonalLocalStorage, saveCoreStateSnapshot, STORAGE_KEY } from './storage';

vi.mock('../../firebase', () => ({}));
vi.mock('../../hooks/useMedications', () => ({ MEDS_STORAGE_KEY: 'dayrhythm_medications_v1' }));
vi.mock('../../services/apiClient', () => ({
  clearGeminiClientCache: () => undefined,
  sanitizePersistedChats: (x: unknown) => x,
}));

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  });
});

describe('sign-out', () => {
  it('clears personal keys but keeps theme and device id', () => {
    const kept = ['dayrhythm_surface_theme_v1', 'dayrhythm_sun_mode_v1', 'dayrhythm_device_id'];
    const personal = [
      STORAGE_KEY, 'dayrhythm_google_offline_queue_v1', 'dr.dayTasks.v1', 'dr.dayTaskLists.v1', 'dr.dayTaskListsSeeded.v1',
      'dayrhythm_chat_offline_queue_v1', 'dayrhythm_medications_v1', 'dayrhythm_offline_tasks_v1_u1',
      'dayrhythm_spirc_pending_ops_u1', 'dayrhythm_spirc_last_server_seq_v2_broker.test_u1',
    ];
    [...kept, ...personal].forEach((k) => store.set(k, 'x'));
    clearAllPersonalLocalStorage();
    expect([...store.keys()].sort()).toEqual([...kept].sort());
  });
});

describe('sign-in', () => {
  it('merges signed-out tasks by id instead of overwriting them', () => {
    const { merged, localOnly } = mergeDayTasksById(
      [{ id: 'a', title: 'cloud' }],
      [{ id: 'a', title: 'stale' }, { id: 'b', title: 'guest' }]
    );
    expect(merged).toEqual([{ id: 'a', title: 'cloud' }, { id: 'b', title: 'guest' }]);
    expect(localOnly.map((t) => t.id)).toEqual(['b']);
  });

  it('merges once, only after a signed-out spell, and not after an account wipe', () => {
    expect(takeGuestDayData().tasksPending()).toBe(false);
    markGuestDayData();
    const first = takeGuestDayData();
    expect(first.tasksPending()).toBe(true);
    first.tasksDone();
    first.listsDone();
    expect(takeGuestDayData().tasksPending()).toBe(false);

    markGuestDayData();
    const switched = takeGuestDayData();
    clearAllPersonalLocalStorage();
    expect(switched.tasksPending()).toBe(false);
  });
});

describe('autosave', () => {
  it('keeps schemaVersion and fields it does not own', () => {
    store.set(STORAGE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, other: 1 }));
    saveCoreStateSnapshot({ hydrationHistory: [] });
    expect(JSON.parse(store.get(STORAGE_KEY)!)).toEqual({ schemaVersion: SCHEMA_VERSION, other: 1, hydrationHistory: [] });
  });
});

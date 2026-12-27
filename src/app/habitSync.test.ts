/** Habit sync safety: a deleted habit stays deleted, an older list never overwrites a newer one. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DynamicHabit } from '../types/dayrhythm';
import { sanitizeRhythmPayload } from '../firebase/habitSanitizers';
import { loadSavedHabits } from '../utils/appHelpers/storage';
import {
  addDeletedHabitIds, habitSyncFields, loadDeletedHabitIds, loadHabitsUpdatedAt, storeHabitsUpdatedAt,
} from '../utils/deletedHabits';
import { applyEntityDelta, type EntityDeltaCtx } from './applyEntityDelta';
import { applyRemoteListsAndHydration, type ApplyRemoteListsCtx } from './applyRemoteLists';
import { hydrateDriveBackup, type HydrateDriveCtx } from './hydrateDriveBackup';
import { useHabitHandlers } from './useHabitHandlers';
import { useBackupActions, type UseBackupActionsParams } from '../hooks/useBackupActions';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { shiftHabitDate } from '../engines/rhythm/habitPause';

const drive = vi.hoisted(() => ({ backup: {} as Record<string, unknown> }));
vi.mock('react', () => ({ useCallback: (f: unknown) => f, useRef: (v: unknown) => ({ current: v }), useEffect: () => {} }));
vi.mock('../firebase', async () => await import('../firebase/sanitizeHabit'));
vi.mock('../utils/appHelpers', () => ({
  HABITS_STORAGE_KEY: 'dayrhythm_habits_v1', STORAGE_KEY: 'state', CAPSULE_PREFS_STORAGE_KEY: 'capsule',
}));
vi.mock('../hooks/useMedications', () => ({ MEDS_STORAGE_KEY: 'meds' }));
vi.mock('../services/apiClient', () => ({}));
vi.mock('../services/spircClient', () => ({ sendEntityDiff: vi.fn() }));
vi.mock('../services/googleDriveStorage', () => ({ loadFromGoogleDriveAppData: async () => ({ status: 'ok', data: drive.backup }) }));
vi.mock('../components/logoRegistry', () => ({ SELECTED_LOGO_STORAGE_KEY: 'logo' }));
vi.mock('./sanitizers', () => ({}));

const habit = (id: string, title = id): DynamicHabit => ({
  id, title, status: 'active', anchor: 'any-free-slot', durationMin: 15, completedDates: [],
});
const ids = (list: DynamicHabit[]) => list.map((h) => h.id);

let habits: DynamicHabit[];
const habitsRef = { current: [] as DynamicHabit[] };
const setHabits = (u: DynamicHabit[] | ((prev: DynamicHabit[]) => DynamicHabit[])) => {
  habits = typeof u === 'function' ? u(habits) : u;
};
const reset = (list: DynamicHabit[]) => { habits = list; habitsRef.current = list; };

beforeEach(() => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
  vi.stubGlobal('window', { localStorage });
  reset([habit('keep'), habit('gone')]);
});

const fullList = (list: DynamicHabit[], meta: Record<string, unknown> = {}) =>
  applyRemoteListsAndHydration(
    { habits: list, ...meta } as never,
    { habitsRef, setHabits, lastSyncedHabitsSigRef: { current: '' }, HABITS_STORAGE_KEY: 'dayrhythm_habits_v1' } as unknown as ApplyRemoteListsCtx
  );

const delta = (id: string, deleted: boolean) =>
  applyEntityDelta(`habit:${id}`, deleted ? {} : { ...habit(id) }, deleted, {
    habitsRef, setHabits, HABITS_STORAGE_KEY: 'dayrhythm_habits_v1',
    lastSpircFullStateRef: { current: {} }, lastServerFieldsRef: { current: {} },
  } as unknown as EntityDeltaCtx);

const driveRestore = (backup: Record<string, unknown>) => {
  drive.backup = { updatedAtMs: 5, ...backup };
  return hydrateDriveBackup('token', {
    lastFirestoreUpdatedAtRef: { current: 0 }, localWriteLockUntilRef: { current: 0 },
    hasHydratedGoogleDriveRef: { current: false }, setHabits, setGoogleDriveSynced: vi.fn(), showToast: vi.fn(),
  } as unknown as HydrateDriveCtx);
};

const push = vi.fn(async (_patch?: unknown) => {});
const handlers = (profileWiring?: Pick<Parameters<typeof useHabitHandlers>[0], 'lifeProfileRef' | 'updateLifeProfileLocal'>) =>
  useHabitHandlers({
    ...profileWiring,
    activeTimeZone: 'Africa/Cairo', habitsRef, setHabits, showToast: vi.fn(),
    pushToTasksVaultImmediately: push, pushFullCloudBackupImmediately: async () => true,
  });

describe('a deleted habit never comes back', () => {
  beforeEach(() => handlers().handleDeleteHabit('gone'));

  it('records the tombstone and bumps the list timestamp', () => {
    expect(loadDeletedHabitIds()).toEqual(['gone']);
    expect(loadHabitsUpdatedAt()).toBeGreaterThan(0);
    expect(habitSyncFields(true)).toEqual({ deletedHabitIds: ['gone'], habitsUpdatedAt: loadHabitsUpdatedAt() });
    expect(habitSyncFields(false)).toEqual({ deletedHabitIds: ['gone'] });
  });

  it.each([
    ['a stale push', { habitsUpdatedAt: 1 }],
    ['a newer list', { habitsUpdatedAt: Date.now() + 60_000 }],
    ['a list without a timestamp', {}],
  ])('through %s', (_name, meta) => {
    fullList([habit('keep'), habit('gone')], meta);
    expect(ids(habits)).toEqual(['keep']);
  });

  it('through a remote delta, a Drive restore or a reload', async () => {
    delta('gone', false);
    expect(ids(habits)).toEqual(['keep']);
    await driveRestore({ habits: [habit('keep'), habit('gone')] });
    expect(ids(habits)).toEqual(['keep']);
    localStorage.setItem('dayrhythm_habits_v1', JSON.stringify([habit('keep'), habit('gone')]));
    expect(ids(loadSavedHabits())).toEqual(['keep']);
  });
});

describe('incoming lists', () => {
  it('a remote delete beats an older full list', () => {
    delta('gone', true);
    fullList([habit('keep'), habit('gone')], { habitsUpdatedAt: 1 });
    expect(ids(habits)).toEqual(['keep']);
    expect(loadDeletedHabitIds()).toEqual(['gone']);
  });

  it('applies tombstones that arrive with a stale list or a Drive backup', async () => {
    storeHabitsUpdatedAt(500);
    fullList([], { habitsUpdatedAt: 1, deletedHabitIds: ['gone'] });
    expect(ids(habits)).toEqual(['keep']);
    await driveRestore({ habits: [], habitsUpdatedAt: 1, deletedHabitIds: ['keep'] });
    expect(habits).toEqual([]);
  });

  it('ignores an older list after a move or an add', async () => {
    const h = handlers();
    h.handleUpdateHabit('keep', { title: 'moved', status: 'active', anchor: 'after-asr', durationMin: 15 });
    h.handleAddHabit({ title: 'new', status: 'active', anchor: 'any-free-slot', durationMin: 15 });
    const mine = habits;
    fullList([habit('keep')], { habitsUpdatedAt: 1 });
    await driveRestore({ habits: [habit('keep')], habitsUpdatedAt: 1 });
    expect(habits).toEqual(mine);
  });

  it('takes a newer list and keeps the sender timestamp', () => {
    const at = Date.now() + 60_000;
    fullList([habit('other')], { habitsUpdatedAt: at });
    expect(ids(habits)).toEqual(['other']);
    expect(loadHabitsUpdatedAt()).toBe(at);
  });
});

describe('local changes', () => {
  it('keeps an intentional skip through edits, remote payloads and reload', () => {
    const action = { ...habits[0], habitDayAction: { kind: 'skip' as const } };
    handlers().handleUpdateHabit('keep', action);
    const outcomes = habits[0].dayOutcomes;
    expect(Object.values(outcomes ?? {})).toEqual(['skipped']);
    handlers().handleUpdateHabit('keep', { ...habits[0], title: 'edited' });
    expect(habits[0].dayOutcomes).toEqual(outcomes);
    const clean = sanitizeRhythmPayload({
      hydrationDateKey: '2026-12-01', habits, cupsLogged: 0, targetCups: 8,
      hydrationWeeklyCounts: [], adhanOverrideSilent: false, lifeProfile: DEFAULT_LIFE_PROFILE,
    });
    expect(clean.habits?.[0].dayOutcomes).toEqual(outcomes);
    expect(loadSavedHabits()[0].dayOutcomes).toEqual(outcomes);
  });
  it('saves a profile pause on action and archives elapsed dates when resumed', async () => {
    const { sanitizeLifeProfile } = await vi.importActual<typeof import('./sanitizers')>('./sanitizers');
    const lifeProfileRef = { current: { ...DEFAULT_LIFE_PROFILE } };
    const h = handlers({ lifeProfileRef, updateLifeProfileLocal: (update) => {
      lifeProfileRef.current = sanitizeLifeProfile(update(lifeProfileRef.current));
      return lifeProfileRef.current;
    } });
    expect(loadHabitsUpdatedAt()).toBe(0);
    const today = getDateIsoInTimeZone('Africa/Cairo');
    const yesterday = shiftHabitDate(today, -1);
    const pause = { kind: 'rest', startDate: yesterday, endDate: today } as const;
    h.handleUpdateHabit('keep', { ...habits[0], habitDayAction: { kind: 'set-pause', pause } });
    expect(lifeProfileRef.current.habitPause).toEqual(pause);
    h.handleToggleHabitToday('keep');
    expect(habits[0].completedDates).toEqual([]);
    h.handleUpdateHabit('keep', { ...habits[0], habitDayAction: { kind: 'set-pause', pause: null } });
    expect(lifeProfileRef.current.habitPause ?? null).toBeNull();
    expect(habits.map((habit) => habit.dayOutcomes)).toEqual([{ [yesterday]: 'skipped' }, { [yesterday]: 'skipped' }]);
  });
  it('an assistant delete is pushed at once and results are returned', async () => {
    push.mockClear();
    const results = await handlers().handleExecuteHabitActions([{ operation: 'remove', habitId: 'gone', title: 'gone' }]);
    expect(results).toEqual([{ id: 'gone', title: 'gone', operation: 'remove', status: 'removed' }]);
    expect(ids((push.mock.calls[0][0] as { habits: DynamicHabit[] }).habits)).toEqual(['keep']);
    expect(loadDeletedHabitIds()).toEqual(['gone']);
  });

  it('a change that changes nothing leaves the timestamp alone', () => {
    handlers().handleDeleteHabit('missing');
    expect(loadHabitsUpdatedAt()).toBe(0);
  });

  it('a manual backup import brings a deleted habit back, and it survives sync', async () => {
    handlers().handleDeleteHabit('gone');
    const { handleImportBackupJson } = useBackupActions({
      activeTimeZone: 'Africa/Cairo', lifeProfile: {}, capsulePrefs: {}, habits, setHabits,
      medications: [], memories: [], creativeActivities: [], hydrationHistory: [], streaks: {}, localWriteLockUntilRef: { current: 0 },
      pushToTasksVaultImmediately: push, pushFullCloudBackupImmediately: async () => true,
      setLifeProfile: vi.fn(), setDeviceSettings: vi.fn(), setMedications: vi.fn(), setMemories: vi.fn(),
      setCreativeActivities: vi.fn(), setStreaks: vi.fn(), setHydrationHistory: vi.fn(),
      setSelectedLogoId: vi.fn(), setCapsulePrefs: vi.fn(), showToast: vi.fn(),
    } as unknown as UseBackupActionsParams);
    const res = await handleImportBackupJson(JSON.stringify({ app: 'DayRhythm', habits: [habit('keep'), habit('gone')] }));
    expect(res.ok).toBe(true);
    expect(habits.map((h) => h.title)).toEqual(['keep', 'gone']);
    expect(habits[0].id).toBe('keep');
    expect(habits[1].id).toMatch(/^hab_/);
    // Another device still holds the old tombstone and sends it with its next write.
    habitsRef.current = habits;
    fullList(undefined as never, { deletedHabitIds: ['gone'] });
    expect(habits.map((h) => h.title)).toEqual(['keep', 'gone']);
    expect(loadDeletedHabitIds()).toEqual(['gone']);
  });
});

describe('tombstone cap', () => {
  it('keeps the newest 100 ids, locally and in the sanitizer', () => {
    const many = Array.from({ length: 130 }, (_, i) => `hab_${i}`);
    addDeletedHabitIds(many);
    expect(loadDeletedHabitIds()).toEqual(many.slice(-100));
    const clean = sanitizeRhythmPayload({
      hydrationDateKey: '2026-12-01', deletedHabitIds: [...many, '', 7 as never], habitsUpdatedAt: 12.4,
    } as never);
    expect(clean.deletedHabitIds).toEqual(many.slice(-100));
    expect(clean.habitsUpdatedAt).toBe(12);
  });
});

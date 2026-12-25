import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { registerDayTaskSink } from '../components/dashboard/dayTaskBus';
import { mergeBackupTasks } from '../components/dashboard/dayTaskLww';
import { migrateDayTask } from '../components/dashboard/dayTaskModel';
import { sanitizeDynamicHabit, sanitizeMedicationItem } from '../firebase';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { useBackupActions, type UseBackupActionsParams } from './useBackupActions';
import { restoreHabits, restoreMedications } from './backupRestoreMerge';

vi.mock('react', async (load) => ({
  ...await load<typeof import('react')>(),
  useCallback: (callback: unknown) => callback,
}));

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  });
  vi.stubGlobal('window', { localStorage });
});
afterEach(() => vi.unstubAllGlobals());

it('merges older file data with device tasks, medication schedules, doses and habits', async () => {
  const today = getDateIsoInTimeZone('UTC');
  const key = today + '|08:00';
  const med = sanitizeMedicationItem({ id: 'm1', name: 'Local', time24: '08:00', times24: ['08:00'] });
  const habit = sanitizeDynamicHabit({ id: 'h1', title: 'Local', editedAtMs: 200, completedDates: [today] });
  const task = migrateDayTask({ title: 'Local', updatedAtMs: 200 }, 't1');
  let tasks = [task, { ...task, id: 't2' }];
  const unregister = registerDayTaskSink({
    applyRemote: vi.fn(), backupFields: () => null,
    mergeBackup(rows, lists) {
      const result = mergeBackupTasks(tasks, rows, lists, []);
      tasks = result.nextAll;
      return result.mergedCount;
    },
  });
  const setMedications = vi.fn();
  const setHabits = vi.fn();
  const pushToTasksVaultImmediately = vi.fn();
  const params = {
    activeTimeZone: 'UTC', lifeProfile: {}, capsulePrefs: {}, hydrationHistory: [], streaks: {}, memories: [], creativeActivities: [],
    localWriteLockUntilRef: { current: 0 },
    medications: [med, { ...med, id: 'm2' }],
    habits: [habit, { ...habit, id: 'h2' }, { ...habit, id: 'h4', editedAtMs: 50 }],
    setMedications, setHabits, pushToTasksVaultImmediately,
    setLifeProfile: vi.fn(), setDeviceSettings: vi.fn(), setMemories: vi.fn(),
    setCreativeActivities: vi.fn(), setStreaks: vi.fn(), setHydrationHistory: vi.fn(),
    setCapsulePrefs: vi.fn(), pushFullCloudBackupImmediately: vi.fn(), showToast: vi.fn(),
  } as unknown as UseBackupActionsParams;
  try {
    const { handleImportBackupJson } = useBackupActions(params);
    const result = await handleImportBackupJson(JSON.stringify({
      app: 'DayRhythm', exportedAtIso: '2025-01-01T00:00:00Z',
      dayTasks: [{ id: 't1', title: 'Old', updatedAtMs: 100 }, { id: 't3', title: 'Missing' }],
      medications: [
        { ...med, name: 'Old', doseStamps: { [key]: 100 }, doseLog: { [today]: ['08:00'] } },
        { ...med, id: 'm3' },
      ],
      habits: ['h1', 'h3', 'h4'].map(id => ({ id, title: 'File', editedAtMs: 100 })),
    }));
    expect(result.ok).toBe(true);
    expect(tasks.map(t => t.id).sort()).toEqual(['t1', 't2', 't3']);
    expect(tasks.find(t => t.id === 't1')?.title).toBe('Local');
    const medications = setMedications.mock.calls[0][0];
    const habits = setHabits.mock.calls[0][0];
    expect(medications).toMatchObject([
      { id: 'm1', name: 'Local', doseStamps: { [key]: 100 }, doseLog: { [today]: [expect.stringMatching(/^08:00/)] } },
      { id: 'm2' }, { id: 'm3' },
    ]);
    expect(habits).toMatchObject([
      { id: 'h1', title: 'Local', completedDates: [today] },
      { id: 'h2' }, { id: 'h4', title: 'File' }, { id: 'h3' },
    ]);
    expect(pushToTasksVaultImmediately).toHaveBeenCalledWith(expect.objectContaining({ medications, habits }));
  } finally {
    unregister();
  }
});

it('keeps newer local undos, tied habit definitions and local items across empty lists', () => {
  const today = '2026-12-24';
  const key = today + '|08:00';
  const med = sanitizeMedicationItem({ id: 'm1', time24: '08:00', times24: ['08:00'], doseStamps: { [key]: 200 } });
  const old = { ...med, doseLog: { [today]: ['08:00'] }, doseStamps: { [key]: 100 } };
  const habit = sanitizeDynamicHabit({ id: 'h1', title: 'Local', editedAtMs: 200, dayStamps: { [today + '|done']: 200 } });
  const tied = { ...habit, title: 'File', completedDates: [today], dayStamps: { [today + '|done']: 100 } };
  expect(restoreMedications([med], [old, old], today)).toEqual([med]);
  expect(restoreHabits([habit], [tied, tied])).toEqual([habit]);
  expect(restoreMedications([med], [], today)).toEqual([med]);
  expect(restoreHabits([habit], [])).toEqual([habit]);
});

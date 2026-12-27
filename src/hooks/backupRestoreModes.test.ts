import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeDynamicHabit, sanitizeMedicationItem } from '../firebase';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { PRE_RESTORE_SNAPSHOT_KEY } from '../utils/appHelpers/storage';
import { loadDeletedHabitIds } from '../utils/deletedHabits';
import { checkBackupFile } from './backupExportHelper';
import { dayCupIds } from '../engines/hydration/hydrationDays';
import { unmatchedDosesToday } from './backupDoseHistory';
import { replaceMedications, restoreHydration } from './backupRestoreMerge';
import { loadDeletedMedicationIds } from './medications/storage';
import { useBackupActions, type UseBackupActionsParams } from './useBackupActions';

vi.mock('react', async (load) => ({
  ...await load<typeof import('react')>(),
  useCallback: (callback: unknown) => callback,
}));

let data: Map<string, string>;
let failWrites = false;

beforeEach(() => {
  data = new Map();
  failWrites = false;
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failWrites) throw new Error('QuotaExceeded');
      data.set(k, v);
    },
    removeItem: (k: string) => { data.delete(k); },
  };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', { localStorage: storage });
});
afterEach(() => vi.unstubAllGlobals());

const today = () => getDateIsoInTimeZone('UTC');
const med = (id: string, time: string, extra: object = {}) =>
  sanitizeMedicationItem({ id, name: id, time24: time, times24: [time], ...extra });
const memory = (id: string, ruleText: string) => ({ id, category: 'health' as const, ruleText, source: 'user' as const });

function setup() {
  const sets = {
    setMedications: vi.fn(), setMemories: vi.fn(), setCreativeActivities: vi.fn(), setHabits: vi.fn(),
    setLifeProfile: vi.fn(), setDeviceSettings: vi.fn(), setStreaks: vi.fn(), setHydrationHistory: vi.fn(),
    setCapsulePrefs: vi.fn(), setSelectedLogoId: vi.fn(), setCompletedOverrides: vi.fn(),
  };
  const push = vi.fn();
  const drive = vi.fn().mockResolvedValue(true);
  const key = `${today()}|08:00`;
  const params = {
    ...sets, activeTimeZone: 'UTC', lifeProfile: { currentTimeZone: 'UTC' }, capsulePrefs: {}, streaks: {},
    deviceSettings: {}, hydrationHistory: [], creativeActivities: [], targetCups: 8, selectedLogoId: 'default',
    localWriteLockUntilRef: { current: 0 },
    medications: [med('m1', '08:00', { doseLog: { [today()]: ['08:00'] }, doseStamps: { [key]: 500 } }), med('new', '09:00')],
    habits: [sanitizeDynamicHabit({ id: 'keep', title: 'Device' }), sanitizeDynamicHabit({ id: 'extra', title: 'Extra' })],
    memories: [memory('a', 'device'), memory('b', 'only device')],
    completedOverrides: { [`${today()}:mine`]: true },
    pushToTasksVaultImmediately: push, pushFullCloudBackupImmediately: drive, showToast: vi.fn(),
  } as unknown as UseBackupActionsParams;
  return { sets, push, drive, restore: useBackupActions(params).handleImportBackupJson };
}

const file = () => JSON.stringify({
  app: 'DayRhythm', version: 3,
  medications: [med('m1', '21:00')],
  habits: [{ id: 'keep', title: 'File' }],
  memories: [memory('a', 'file'), memory('c', 'only file')],
  completedOverrides: { [`${today()}:theirs`]: true },
});

describe('restore modes', () => {
  it.each(['merge', 'replace'] as const)('%s sends the cloud exactly what it kept locally', async (mode) => {
    const { sets, push, drive, restore } = setup();
    expect((await restore(file(), mode)).ok).toBe(true);
    const local = {
      medications: sets.setMedications.mock.calls[0][0],
      habits: sets.setHabits.mock.calls[0][0],
      memories: sets.setMemories.mock.calls[0][0],
    };
    expect(push).toHaveBeenCalledWith(expect.objectContaining({
      ...local, completedOverrides: sets.setCompletedOverrides.mock.calls[0][0],
    }));
    expect(drive).toHaveBeenCalledWith(undefined, expect.objectContaining(local));
    expect(JSON.parse(data.get(PRE_RESTORE_SNAPSHOT_KEY)!).medications).toHaveLength(2);
  });

  it('merge keeps device items, schedules and ticks and adds what is missing', async () => {
    const { sets, restore } = setup();
    const result = await restore(file(), 'merge');
    expect(sets.setMedications.mock.calls[0][0]).toMatchObject([{ id: 'm1', time24: '08:00' }, { id: 'new' }]);
    expect(sets.setMemories.mock.calls[0][0].map((m: { ruleText: string }) => m.ruleText))
      .toEqual(['device', 'only device', 'only file']);
    expect(sets.setCompletedOverrides.mock.calls[0][0]).toEqual({ [`${today()}:mine`]: true, [`${today()}:theirs`]: true });
    expect(sets.setDeviceSettings).not.toHaveBeenCalled();
    expect(result.summaryAr).toContain('دون تغيير المواعيد');
  });

  it('replace takes the file schedule, keeps the taken dose and tombstones what is gone', async () => {
    const { sets, restore } = setup();
    await restore(file(), 'replace');
    const meds = sets.setMedications.mock.calls[0][0];
    expect(meds).toMatchObject([{ id: 'm1', time24: '21:00' }]);
    expect(meds).toHaveLength(1);
    expect(meds[0].doseStamps[`${today()}|21:00`]).toBe(500);
    expect(meds[0].doseLog[today()]).toEqual([expect.stringMatching(/^21:00/)]);
    expect(loadDeletedMedicationIds()).toContain('new');
    expect(sets.setHabits.mock.calls[0][0]).toMatchObject([{ id: 'keep', title: 'File' }]);
    expect(loadDeletedHabitIds()).toEqual(['extra']);
    expect(sets.setMemories.mock.calls[0][0].map((m: { id: string }) => m.id)).toEqual(['a', 'c']);
    expect(sets.setCompletedOverrides.mock.calls[0][0]).toEqual({ [`${today()}:mine`]: false, [`${today()}:theirs`]: true });
  });

  it('replace keeps history when a two-dose schedule moves, and says today needs a look', () => {
    const ms = Date.now() - 60_000;
    const taken = med('m2', '08:00', {
      times24: ['08:00', '20:00'], doseLog: { [today()]: ['08:00'] }, doseStamps: { [`${today()}|08:00`]: ms },
    });
    const [next] = replaceMedications([taken], [med('m2', '09:00', { times24: ['09:00', '21:00'] })], today());
    expect(next.times24).toEqual(['09:00', '21:00']);
    expect(next.doseLog?.[today()]).toContain('08:00');
    expect(unmatchedDosesToday([next], today())).toBe(1);
  });

  it('replace moves a single daily dose to the new time with its real tap time', () => {
    const ms = Date.now() - 60_000;
    const taken = med('m1', '08:00', {
      doseLog: { [today()]: ['08:00'] },
      doseLedger: { [`med_m1_${today()}_480`]: { dateKey: today(), doseKey: '08:00', takenAtMs: ms } },
    });
    const [next] = replaceMedications([taken], [med('m1', '21:00')], today());
    expect(next.doseLog?.[today()]).toEqual([expect.stringMatching(/^21:00/)]);
    expect(Object.values(next.doseLedger ?? {})).toContainEqual(expect.objectContaining({ doseKey: '21:00', takenAtMs: ms }));
  });

  it('water keeps every cup from both copies under ids sync will accept', () => {
    const day = { dateKey: today(), labelAr: 'اليوم', targetCups: 4, cupsLogged: 1, slots: [true, false, false, false], removedOpIds: ['gone'] };
    const [next] = restoreHydration([day], [{ ...day, cupsLogged: 2, slots: [false, true, false, false], slotOpIds: ['', 'gone'] }]);
    expect(next.cupsLogged).toBe(2);
    expect(dayCupIds(next).filter(Boolean)).toHaveLength(2);
    expect(dayCupIds(next)).not.toContain('gone');
  });

  it('changes nothing when the safety snapshot cannot be saved', async () => {
    const { sets, push, drive, restore } = setup();
    failWrites = true;
    expect((await restore(file(), 'replace')).ok).toBe(false);
    expect(Object.values(sets).some((set) => set.mock.calls.length)).toBe(false);
    expect(push).not.toHaveBeenCalled();
    expect(drive).not.toHaveBeenCalled();
  });

  it('validates the version and rejects crash-screen exports', () => {
    const check = (extra: object) => checkBackupFile(JSON.stringify({ app: 'DayRhythm', ...extra }));
    expect(check({})).toMatchObject({ ok: true, version: 1 });
    for (const version of [0, 1.5, '3', 4]) expect(check({ version }).ok).toBe(false);
    expect(check({ kind: 'raw-recovery' }).ok).toBe(false);
  });
});

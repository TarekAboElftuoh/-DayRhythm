/** Old backup and storage shapes restore without loss, and running a migration again changes nothing. */
import { describe, expect, it } from 'vitest';
import { migrateAppState, SCHEMA_VERSION } from '../../../utils/schemaMigration';
import { migrateDayTask, toDoc } from '../../../components/dashboard/dayTaskModel';
import { checkBackupFile } from '../../../hooks/backupExportHelper';
import { buildRestoreResult, type RestoreLocalState } from '../../../hooks/backupRestoreResult';
import { DEFAULT_LIFE_PROFILE } from '../../../engines/lifeRhythmEngine';
import { DEFAULT_DEVICE_SETTINGS } from '../../../firebase/typesAndDefaults';
import { buildInitialHydrationHistory } from '../../../utils/appHelpers/hydration';

const local = (): RestoreLocalState => ({
  activeTimeZone: 'Africa/Cairo', lifeProfile: DEFAULT_LIFE_PROFILE, deviceSettings: DEFAULT_DEVICE_SETTINGS,
  medications: [], memories: [], creativeActivities: [], habits: [],
  hydrationHistory: buildInitialHydrationHistory(8, 'Africa/Cairo'),
  streaks: { dailyCommitmentDays: 0, dailyCommitmentDoneToday: false, waterTargetDays: 0, waterTargetDoneToday: false },
  selectedLogoId: 'x', capsulePrefs: { orientation: 'horizontal', size: 'md' },
});
const legacy = {
  app: 'DayRhythm',
  lifeProfile: { weightKg: 82, fastingWhiteDays: true },
  medications: [{ id: 'm1', name: 'Vit D', time24: '09:00' }],
  habits: [{ id: 'h1', title: 'Read', completedDates: ['2026-01-02'] }],
  memories: [{ id: 'mem1', ruleText: 'r' }],
  creativeActivities: [{ id: 'c1', name: 'Draw', loggedDates: ['2026-01-02'] }],
};
const ids = (rows?: Array<{ id: string }>) => rows?.map((r) => r.id);

describe('legacy backup files', () => {
  it.each([[undefined], [1], [2]])('version %s restores every row, and twice is the same as once', (version) => {
    const file = checkBackupFile(JSON.stringify({ ...legacy, ...(version && { version }) }));
    expect(file.ok).toBe(true);
    if (!file.ok) return;
    for (const mode of ['merge', 'replace'] as const) {
      const first = buildRestoreResult(file.payload, local(), mode);
      expect([first.medications, first.habits, first.memories, first.creativeActivities].map(ids))
        .toEqual([['m1'], ['h1'], ['mem1'], ['c1']]);
      const again = buildRestoreResult(file.payload, {
        ...local(), medications: first.medications!, habits: first.habits!, memories: first.memories!,
        creativeActivities: first.creativeActivities!,
      }, mode);
      expect([again.medications, again.habits, again.memories, again.creativeActivities].map(ids))
        .toEqual([['m1'], ['h1'], ['mem1'], ['c1']]);
      expect(again.habits![0].completedDates).toEqual(['2026-01-02']);
    }
  });

  it('a file cut short or from a newer app is refused, not half applied', () => {
    expect(checkBackupFile(JSON.stringify(legacy).slice(0, -9)).ok).toBe(false);
    expect(checkBackupFile(JSON.stringify({ ...legacy, version: 99 })).ok).toBe(false);
  });
});

describe('repeated migrations', () => {
  it('state: a second and third pass change nothing and keep unknown fields', () => {
    const once = migrateAppState({
      ...legacy, extra: { keep: true },
      travelState: { active: true, returnDate: '2026-04-01', deferredHabitIds: ['h1'], updatedAt: 5 },
    });
    expect(once.schemaVersion).toBe(SCHEMA_VERSION);
    expect(once.extra).toEqual({ keep: true });
    expect(once.lifeProfile.whiteDaysEnabled).toBe(true);
    expect(migrateAppState(JSON.parse(JSON.stringify(once)))).toEqual(once);
    expect(migrateAppState(migrateAppState(once))).toEqual(once);
  });

  it('task rows: legacy row keeps its schedule, and reload loops are stable', () => {
    const row = {
      id: 't1', title: 't', dueDate: '2026-03-01', dueTime: '09:00', createdAt: 5,
      recurrence: { freq: 'weekly', interval: 2 }, subtasks: [{ id: 's', title: 's', done: true }],
    };
    const once = migrateDayTask(row, 'x');
    expect(once).toMatchObject({ scheduledDate: '2026-03-01', scheduledTime: '09:00', updatedAtMs: 5 });
    let cur = once;
    for (let i = 0; i < 3; i++) cur = migrateDayTask(JSON.parse(JSON.stringify(toDoc(cur))), 'x');
    expect(cur).toEqual(once);
  });
});

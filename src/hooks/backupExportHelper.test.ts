import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerDayTaskSink, type DayTaskSink } from '../components/dashboard/dayTaskBus';
import { migrateDayTask, toSpircPayload } from '../components/dashboard/dayTaskModel';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { sanitizeDynamicHabit, sanitizeLifeProfile, sanitizeMedicationItem } from '../firebase';
import type { DayTaskDoc } from '../types/rhythm/dayTask';
import {
  BACKUP_SCHEMA_VERSION,
  buildBackupJsonPayload,
  importDayTasksFromBackup,
  checkBackupFile,
  sanitizeImportedCompletedOverrides,
  sanitizeImportedPomodoro,
  sanitizeImportedTravelState,
  type BackupJsonExportParams,
} from './backupExportHelper';
import type { TravelState } from '../types/dayrhythm';

const BASE_PARAMS: BackupJsonExportParams = {
  todayIso: '2026-12-10',
  lifeProfile: {} as BackupJsonExportParams['lifeProfile'],
  medications: [],
  memories: [],
  creativeActivities: [],
  habits: [],
  hydrationHistory: [],
  streaks: { dailyCommitmentDays: 0, dailyCommitmentDoneToday: false, waterTargetDays: 0, waterTargetDoneToday: false },
  deviceSettings: {} as BackupJsonExportParams['deviceSettings'],
  selectedLogoId: 'default',
  capsulePrefs: { orientation: 'horizontal', size: 'md' },
};

const readBackupJsonPayload = (raw: string) => {
  const file = checkBackupFile(raw);
  return file.ok ? file.payload : undefined;
};

const SAMPLE_TASK: DayTaskDoc = {
  id: 'task_1', title: 'مراجعة الخطة', completed: false, listId: 'inbox',
  priority: 'medium', subtasks: [], createdAt: 1700000000000, updatedAtMs: 1700000000000,
};

let unregister: (() => void) | null = null;

afterEach(() => {
  unregister?.();
  unregister = null;
});

function mountSink(overrides: Partial<DayTaskSink> = {}) {
  const sink: DayTaskSink = {
    applyRemote: vi.fn(),
    mergeBackup: vi.fn((rows) => rows.length),
    backupFields: vi.fn(() => null),
    ...overrides,
  };
  unregister = registerDayTaskSink(sink);
  return sink;
}

describe('backupExportHelper DayTask integration', () => {
  it('omits dayTasks and dayTaskLists when sink is not hydrated', () => {
    const payloadNoSink = buildBackupJsonPayload(BASE_PARAMS);
    expect(payloadNoSink.version).toBe(BACKUP_SCHEMA_VERSION);
    expect('dayTasks' in payloadNoSink).toBe(false);
    expect('dayTaskLists' in payloadNoSink).toBe(false);

    mountSink({ backupFields: vi.fn(() => null) });
    const payloadUnhydrated = buildBackupJsonPayload(BASE_PARAMS);
    expect('dayTasks' in payloadUnhydrated).toBe(false);
    expect('dayTaskLists' in payloadUnhydrated).toBe(false);
  });

  it('includes dayTasks and dayTaskLists when sink is hydrated', () => {
    mountSink({
      backupFields: vi.fn(() => ({ dayTasks: [SAMPLE_TASK], dayTaskLists: ['inbox', 'work'] })),
    });
    const payload = buildBackupJsonPayload(BASE_PARAMS);
    expect(payload.version).toBe(BACKUP_SCHEMA_VERSION);
    expect(payload.dayTasks).toEqual([SAMPLE_TASK]);
    expect(payload.dayTaskLists).toEqual(['inbox', 'work']);
  });

  it('round-trips travelState and completedOverrides in the current format', () => {
    const travelState: TravelState = {
      active: true,
      location: { id: 'ruh', nameAr: 'الرياض', nameEn: 'Riyadh', lat: 24.7136, lng: 46.6753, tzOffsetHours: 3, timeZone: 'Asia/Riyadh' },
      distanceKm: 1600,
      durationMode: 'until_return',
      returnDate: '2026-12-20',
      deferredCategories: ['sunlight'],
      deferredMedIds: ['m1'],
      deferredHabitIds: ['h1'],
      updatedAt: 1700000000000,
      postponedTaskIds: ['room_cleanup'],
      enabledWorkTaskIds: ['deep_work_1'],
    };
    const completedOverrides = { '2026-12-10:blk_1': true, '2026-12-10:blk_2': false };
    const payload = buildBackupJsonPayload({ ...BASE_PARAMS, travelState, completedOverrides });
    expect(payload.version).toBe(3);
    expect(sanitizeImportedTravelState(payload.travelState)).toEqual(travelState);
    expect(sanitizeImportedCompletedOverrides({ ...payload.completedOverrides, legacy_undated: true }))
      .toEqual(completedOverrides);
  });

  it('preserves fallback travelState and completedOverrides when importing v1 backups', () => {
    const fallbackTravel: TravelState = {
      active: false,
      location: { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: 'Africa/Cairo' },
      distanceKm: 0,
      durationMode: 'until_return',
      deferredCategories: [],
      deferredMedIds: [],
      deferredHabitIds: [],
      updatedAt: 1,
      postponedTaskIds: [],
      enabledWorkTaskIds: [],
    };
    const fallbackCompleted = { '2026-12-10:blk_keep': true };
    expect(sanitizeImportedTravelState(undefined, fallbackTravel)).toBe(fallbackTravel);
    expect(sanitizeImportedCompletedOverrides(undefined, fallbackCompleted)).toBe(fallbackCompleted);
  });

  it.each([1, 2])('reads v%i backups with legacy dose logs and no focus snapshot', (version) => {
    const parsed = readBackupJsonPayload(JSON.stringify({
      app: 'DayRhythm', version, medications: [{ id: 'm1', name: 'Med', time24: '08:00' }],
    }));
    expect(parsed).toMatchObject({ version, medications: [{ id: 'm1' }] });
    expect(sanitizeImportedPomodoro(parsed?.pomodoro)).toBeUndefined();
    expect(sanitizeMedicationItem({ id: 'm1', takenDosesToday: ['08:00'] })).not.toHaveProperty('doseLedger');
  });

  it('round-trips 1A0 fields through the exported JSON and restore sanitizers', () => {
    const day = '2026-12-12';
    const block = { blockId: 'blk_1', dateKey: day };
    const lifeProfile: BackupJsonExportParams['lifeProfile'] = {
      ...DEFAULT_LIFE_PROFILE, autoStartFocusBlockIds: [block.blockId],
      focusBlockResults: { [`${day}:${block.blockId}`]: {
        sessionId: 'focus_1', actualMinutes: 20, outcome: 'partial', completedAtMs: 1_201_000,
      } },
      habitPause: { kind: 'illness', startDate: day, endDate: day },
    };
    const pomodoro: BackupJsonExportParams['pomodoro'] = {
      phase: 'focus', presetMinutes: 25, remainingSeconds: 0, totalSeconds: 1500,
      isRunning: false, completedCycles: 1,
      focusSession: { id: 'focus_1', title: 'Write', block, plannedMinutes: 25, elapsedMinutes: 20,
        startedAtMs: 1_000, updatedAtMs: 1_201_000, endsAtMs: 1_201_000, phase: 'finished', outcome: 'partial' },
    };
    const medication = sanitizeMedicationItem({
      id: 'm1', name: 'Med', time24: '08:00', remainingDoses: 5,
      doseAnchors: { '08:00': { ref: 'fajr', edge: 'after', offsetMin: 20 } },
      doseLedger: { [`med_m1_${day}_480`]: { dateKey: day, doseKey: '08:00', takenAtMs: 123_000 } },
      minimumDoseIntervalMinutes: 240, doseFollowUp: { occurrenceKey: 'next', dueAtMs: 2_000_000 },
    });
    const habit = sanitizeDynamicHabit({ id: 'h1', title: 'Read', dayOutcomes: { [day]: 'skipped' },
      consistency30Day: { windowEndDate: day, completedDays: 17, dueDays: 20 } });
    const task: DayTaskDoc = { ...SAMPLE_TASK, prayerAnchor: { ref: 'asr', edge: 'after', offsetMin: 15 } };
    const sink = mountSink({ backupFields: () => ({ dayTasks: [toSpircPayload(task)], dayTaskLists: ['inbox'] }) });
    const payload = buildBackupJsonPayload({ ...BASE_PARAMS, lifeProfile, pomodoro, medications: [medication], habits: [habit] });
    const parsed = readBackupJsonPayload(JSON.stringify(payload));
    if (!parsed) throw new Error('Expected a DayRhythm backup');
    expect(parsed).toMatchObject({ version: 3, lifeProfile, medications: [medication], habits: [habit] });
    expect(sanitizeImportedPomodoro(parsed.pomodoro)).toEqual(pomodoro);
    expect(sanitizeLifeProfile(lifeProfile)).toMatchObject({
      autoStartFocusBlockIds: lifeProfile.autoStartFocusBlockIds, focusBlockResults: lifeProfile.focusBlockResults,
      habitPause: lifeProfile.habitPause,
    });
    expect(sanitizeMedicationItem(medication)).toMatchObject({
      doseAnchors: medication.doseAnchors, doseLedger: medication.doseLedger, minimumDoseIntervalMinutes: 240,
      doseFollowUp: medication.doseFollowUp, remainingDoses: 5,
    });
    expect(sanitizeDynamicHabit(habit)).toMatchObject({ dayOutcomes: habit.dayOutcomes, consistency30Day: habit.consistency30Day });
    expect(importDayTasksFromBackup(parsed)).toBe(1);
    expect(sink.mergeBackup).toHaveBeenCalledWith([task], ['inbox']);
    expect(migrateDayTask(toSpircPayload(task), task.id).prayerAnchor).toEqual(task.prayerAnchor);
  });

  it('returns 0 merges when dayTasks key is missing', () => {
    const sink = mountSink();
    expect(importDayTasksFromBackup({ app: 'DayRhythm', version: 1 })).toBe(0);
    expect(sink.mergeBackup).not.toHaveBeenCalled();
  });

  it('returns 0 merges for empty dayTasks array without wiping', () => {
    const sink = mountSink({ mergeBackup: vi.fn((rows) => rows.length) });
    expect(importDayTasksFromBackup({ dayTasks: [] })).toBe(0);
    expect(sink.mergeBackup).toHaveBeenCalledWith([], undefined);
  });

  it('delegates valid dayTasks and dayTaskLists arrays to registered sink', () => {
    const sink = mountSink({ mergeBackup: vi.fn(() => 2) });
    const count = importDayTasksFromBackup({
      dayTasks: [SAMPLE_TASK],
      dayTaskLists: ['inbox', 'work'],
    });
    expect(count).toBe(2);
    expect(sink.mergeBackup).toHaveBeenCalledWith([SAMPLE_TASK], ['inbox', 'work']);
  });
});

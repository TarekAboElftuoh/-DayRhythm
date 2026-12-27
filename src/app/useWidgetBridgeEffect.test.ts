import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import type { DayTask, DynamicHabit, PrayerTimeItem } from '../types/dayrhythm';
import {
  WIDGET_ACTION_RECEIPTS_KEY,
  drainPendingWidgetActions,
  readWidgetActionReceipts,
  syncWidgetBridgeStep,
} from './useWidgetBridgeEffect';

const TODAY = '2026-06-15';
const TZ = 'Africa/Cairo';
const storage = new Map<string, string>();

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => { storage.set(k, v); },
      removeItem: (k: string) => { storage.delete(k); },
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

const PRAYERS: PrayerTimeItem[] = [
  { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🕌', adhanMinutes: 250, alarmMinutes: 247, isObligatory: true },
  { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '🌅', adhanMinutes: 355, alarmMinutes: 355, isObligatory: false },
  { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '🕌', adhanMinutes: 775, alarmMinutes: 772, isObligatory: true },
  { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🕌', adhanMinutes: 990, alarmMinutes: 987, isObligatory: true },
  { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🕌', adhanMinutes: 1197, alarmMinutes: 1194, isObligatory: true },
  { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🕌', adhanMinutes: 1285, alarmMinutes: 1282, isObligatory: true },
];

const PLAN = { bedtimeMin: 1380, bedtimeAbsMin: 1380, sunriseMin: 355, maghribMin: 1197 };

function makeTask(completed = false, subDone = false): DayTask {
  return {
    id: 'task-1', title: 'تجهيز العرض', completed, listId: 'مهامي', priority: 'high',
    scheduledDate: TODAY, createdAt: 1000, updatedAtMs: 1000,
    subtasks: [{ id: 'sub-1', title: 'الشريحة الأولى', done: subDone }],
  };
}

function makeHabit(doneToday = false): DynamicHabit {
  return {
    id: 'hab-1', title: '📖 قراءة', status: 'active', anchor: 'after-fajr',
    durationMin: 15, completedDates: doneToday ? [TODAY] : [],
  };
}

describe('useWidgetBridgeEffect drain-before-push', () => {
  it('drains task, subtask, and habit actions and acks each actionId', () => {
    const patchTask = vi.fn();
    const toggleHabitToday = vi.fn();
    const ackWidgetAction = vi.fn();
    const queue = JSON.stringify([
      { actionId: 'a1', kind: 'toggle_task', taskId: 'task-1', completed: true, timestampMs: 2000 },
      { actionId: 'a2', kind: 'toggle_subtask', taskId: 'task-1', subtaskId: 'sub-1', completed: true, timestampMs: 2001 },
      { actionId: 'a3', kind: 'toggle_habit', habitId: 'hab-1', completed: true, timestampMs: 2002 },
    ]);

    const res = drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => queue, ackWidgetAction },
      tasks: [makeTask(false, false)], patchTask,
      habits: [makeHabit(false)], toggleHabitToday, todayIso: TODAY,
    });

    expect(res).toEqual({ drained: 3, applied: 3 });
    expect(patchTask).toHaveBeenNthCalledWith(1, 'task-1', { completed: true });
    expect(patchTask).toHaveBeenNthCalledWith(2, 'task-1', {
      subtasks: [{ id: 'sub-1', title: 'الشريحة الأولى', done: true, completedAt: 2001 }],
    });
    expect(toggleHabitToday).toHaveBeenCalledWith('hab-1');
    expect(ackWidgetAction.mock.calls.map((c) => c[0])).toEqual(['a1', 'a2', 'a3']);
    expect(readWidgetActionReceipts()).toEqual(['a1', 'a2', 'a3']);
  });

  it('is idempotent on replayed actionId and already-matching state', () => {
    const patchTask = vi.fn();
    const toggleHabitToday = vi.fn();
    const ackWidgetAction = vi.fn();
    const first = JSON.stringify([{ actionId: 'dup-1', kind: 'toggle_task', taskId: 'task-1', completed: true }]);

    drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => first, ackWidgetAction },
      tasks: [makeTask(false)], patchTask, habits: [makeHabit(false)], toggleHabitToday, todayIso: TODAY,
    });
    expect(patchTask).toHaveBeenCalledTimes(1);

    // Replay same actionId -> skipped, still acked
    const replay = drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => first, ackWidgetAction },
      tasks: [makeTask(false)], patchTask, habits: [makeHabit(false)], toggleHabitToday, todayIso: TODAY,
    });
    expect(replay).toEqual({ drained: 0, applied: 0 });
    expect(patchTask).toHaveBeenCalledTimes(1);
    expect(ackWidgetAction).toHaveBeenCalledTimes(2);

    // New actionId targeting already-completed habit -> no redundant toggle, still acked
    const noop = JSON.stringify([{ actionId: 'new-2', kind: 'toggle_habit', habitId: 'hab-1', completed: true }]);
    const noopRes = drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => noop, ackWidgetAction },
      tasks: [makeTask(true)], patchTask, habits: [makeHabit(true)], toggleHabitToday, todayIso: TODAY,
    });
    expect(noopRes).toEqual({ drained: 1, applied: 0 });
    expect(toggleHabitToday).not.toHaveBeenCalled();
    expect(ackWidgetAction).toHaveBeenLastCalledWith('new-2');
    expect(storage.get(WIDGET_ACTION_RECEIPTS_KEY)).toContain('new-2');
  });

  it('blocks stale push when drain applied mutations, then pushes deduplicated snapshot', () => {
    const patchTask = vi.fn();
    const toggleHabitToday = vi.fn();
    const ackWidgetAction = vi.fn();
    const syncWidgetSnapshot = vi.fn();
    const lastPushedSigRef = { current: '' };
    let pendingJson = JSON.stringify([{ actionId: 'g1', kind: 'toggle_task', taskId: 'task-1', completed: true }]);
    const bridge = {
      consumePendingWidgetActions: () => { const out = pendingJson; pendingJson = '[]'; return out; },
      ackWidgetAction, syncWidgetSnapshot,
    };
    const nowMs = zonedMinuteToEpochMs(TODAY, 14 * 60, TZ);

    // Step 1: pending mutation drains -> skips pushing stale pre-patch snapshot
    const step1 = syncWidgetBridgeStep({
      bridge, tasks: [makeTask(false)], patchTask, habits: [makeHabit(false)], toggleHabitToday,
      todayIso: TODAY, timeZone: TZ, sunMode: true, autoSun: false, prayers: PRAYERS,
      dailyRhythmPlan: PLAN, resolvedHabits: [], liveBlocks: [], lastPushedSigRef, nowMs,
    });
    expect(step1).toEqual({ drained: 1, applied: 1, pushed: false });
    expect(syncWidgetSnapshot).not.toHaveBeenCalled();

    // Step 2: state committed with completed=true -> pushes fresh snapshot once
    const step2 = syncWidgetBridgeStep({
      bridge, tasks: [makeTask(true)], patchTask, habits: [makeHabit(false)], toggleHabitToday,
      todayIso: TODAY, timeZone: TZ, sunMode: true, autoSun: false, prayers: PRAYERS,
      dailyRhythmPlan: PLAN, resolvedHabits: [], liveBlocks: [], lastPushedSigRef, nowMs: nowMs + 1000,
    });
    expect(step2).toEqual({ drained: 0, applied: 0, pushed: true });
    expect(syncWidgetSnapshot).toHaveBeenCalledTimes(1);
    expect(JSON.parse(syncWidgetSnapshot.mock.calls[0][0]).tasks[0].completed).toBe(true);

    // Step 3: identical state at later timestamp -> deduplicated (no redundant push)
    const step3 = syncWidgetBridgeStep({
      bridge, tasks: [makeTask(true)], patchTask, habits: [makeHabit(false)], toggleHabitToday,
      todayIso: TODAY, timeZone: TZ, sunMode: true, autoSun: false, prayers: PRAYERS,
      dailyRhythmPlan: PLAN, resolvedHabits: [], liveBlocks: [], lastPushedSigRef, nowMs: nowMs + 60_000,
    });
    expect(step3).toEqual({ drained: 0, applied: 0, pushed: false });
    expect(syncWidgetSnapshot).toHaveBeenCalledTimes(1);
  });
});

describe('useWidgetBridgeEffect snapshot retry', () => {
  function makeDeps() {
    return {
      bridge: {}, tasks: [makeTask()], patchTask: vi.fn(), habits: [makeHabit()], toggleHabitToday: vi.fn(),
      todayIso: TODAY, timeZone: TZ, sunMode: true, autoSun: false, prayers: PRAYERS,
      dailyRhythmPlan: PLAN, resolvedHabits: [], liveBlocks: [], lastPushedSigRef: { current: '' },
      nowMs: zonedMinuteToEpochMs(TODAY, 14 * 60, TZ),
    };
  }

  it('retries the same snapshot after the native push throws', () => {
    const syncWidgetSnapshot = vi.fn<(snapshot: string) => void>().mockImplementationOnce(() => {
      throw new Error('Native bridge unavailable');
    });
    const deps = { ...makeDeps(), bridge: { syncWidgetSnapshot } };

    expect(syncWidgetBridgeStep(deps)).toEqual({ drained: 0, applied: 0, pushed: false });
    expect(deps.lastPushedSigRef.current).toBe('');

    expect(syncWidgetBridgeStep(deps)).toEqual({ drained: 0, applied: 0, pushed: true });
    expect(deps.lastPushedSigRef.current).not.toBe('');
    expect(syncWidgetSnapshot).toHaveBeenCalledTimes(2);
    expect(syncWidgetSnapshot.mock.calls[1]).toEqual(syncWidgetSnapshot.mock.calls[0]);
    expect(syncWidgetSnapshot.mock.contexts).toEqual([deps.bridge, deps.bridge]);
  });

  it('leaves the signature empty when the snapshot method is missing', () => {
    const deps = makeDeps();

    expect(syncWidgetBridgeStep(deps)).toEqual({ drained: 0, applied: 0, pushed: false });
    expect(deps.lastPushedSigRef.current).toBe('');
  });

  it('pushes live hydration and nextDose derived from medications and never acks unapplied water_add', () => {
    const ackWidgetAction = vi.fn();
    const syncWidgetSnapshot = vi.fn();
    const queue = JSON.stringify([{ actionId: 'w_unready', kind: 'water_add', source: 'widget', timestampMs: 1000 }]);
    const med = {
      id: 'm1', name: 'دواء', time24: '15:00', times24: ['15:00'],
      doseNote: '', takenDateKey: '', calendarEventId: '', takenDates: [],
    };

    const res = syncWidgetBridgeStep({
      ...makeDeps(),
      bridge: { consumePendingWidgetActions: () => queue, ackWidgetAction, syncWidgetSnapshot },
      hydration: { count: 3, goal: 8, dateIso: TODAY },
      medications: [med],
      logWaterCup: () => false,
    });
    expect(res).toEqual({ drained: 0, applied: 0, pushed: true });
    expect(ackWidgetAction).not.toHaveBeenCalled();
    const pushed = JSON.parse(String(syncWidgetSnapshot.mock.calls[0][0]));
    expect(pushed.hydration).toEqual({ count: 3, goal: 8, dateIso: TODAY });
    expect(pushed.nextDose).toMatchObject({ medicationId: 'm1', doseTime24: '15:00', taken: false, canUndo: false });
  });
});

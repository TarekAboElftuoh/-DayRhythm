import { describe, expect, it } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import type { DayTask, PrayerTimeItem, ResolvedHabitPlacement, ScheduleBlock } from '../types/dayrhythm';
import { buildWidgetSnapshot, widgetSnapshotSignature } from './widgetSnapshotBuilder';

const TODAY = '2026-06-15';
const TZ = 'Africa/Cairo';

const PRAYERS: PrayerTimeItem[] = [
  { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🕌', adhanMinutes: 4 * 60 + 10, alarmMinutes: 4 * 60 + 7, isObligatory: true },
  { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '🌅', adhanMinutes: 5 * 60 + 55, alarmMinutes: 5 * 60 + 55, isObligatory: false },
  { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '🕌', adhanMinutes: 12 * 60 + 55, alarmMinutes: 12 * 60 + 52, isObligatory: true },
  { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🕌', adhanMinutes: 16 * 60 + 30, alarmMinutes: 16 * 60 + 27, isObligatory: true },
  { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🕌', adhanMinutes: 19 * 60 + 57, alarmMinutes: 19 * 60 + 54, isObligatory: true },
  { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🕌', adhanMinutes: 21 * 60 + 25, alarmMinutes: 21 * 60 + 22, isObligatory: true },
];

const PLAN = { bedtimeMin: 23 * 60, bedtimeAbsMin: 23 * 60, sunriseMin: 5 * 60 + 55, maghribMin: 19 * 60 + 57 };

function mkTask(partial: Partial<DayTask> & { id: string; title: string }): DayTask {
  return {
    completed: false, listId: 'مهامي', priority: 'medium', subtasks: [],
    createdAt: 1000, updatedAtMs: 1000, ...partial,
  };
}

function mkBlock(partial: Partial<ScheduleBlock> & { id: string; categoryAr: string; startMin: number; durationMin: number }): ScheduleBlock {
  return {
    emojiPair: '📅', minDurationMin: 5, isAnchor: false, travelGroup: 'B_WORK',
    canShiftEvening: false, completed: false, deleted: false, dateIso: TODAY, ...partial,
  };
}

function mkHabit(id: string, title: string, startMin: number, completedToday = false, dueToday = true): ResolvedHabitPlacement {
  return {
    habit: {
      id, title, status: 'active', anchor: 'after-fajr', durationMin: 20,
      completedDates: completedToday ? [TODAY] : [],
    },
    dueToday, completedToday, isFallbackSlot: false, isFlexibleUnplaced: false,
    slot: { startMin, endMin: startMin + 20, time24: '08:00', windowLabel: 'صباحاً' },
  };
}

describe('buildWidgetSnapshot', () => {
  it('supports Mode A today, Mode B list/backlog, and Mode C subtasks with 12h labels', () => {
    const nowMs = zonedMinuteToEpochMs(TODAY, 14 * 60, TZ);
    const tasks: DayTask[] = [
      mkTask({ id: 't_backlog', title: 'مراجعة أرشيف', listId: 'العمل', priority: 'low', dueDate: '2026-06-20' }),
      mkTask({
        id: 't_today', title: 'تسليم التقرير', priority: 'high', scheduledDate: TODAY, scheduledTime: '15:30', durationMin: 45,
        subtasks: [
          { id: 's1', title: 'تجميع الأرقام', done: true },
          { id: 's2', title: 'مراجعة نهائية', done: false },
        ],
      }),
      mkTask({ id: 't_deleted', title: 'محذوفة', deleted: true, scheduledDate: TODAY }),
    ];

    const snap = buildWidgetSnapshot({
      nowMs, todayIso: TODAY, timeZone: TZ, sunMode: true, autoSun: true,
      prayers: PRAYERS, dailyRhythmPlan: PLAN, tasks, resolvedHabits: [], liveBlocks: [],
    });

    expect(snap.v).toBe(1);
    expect(snap.theme).toBe('sun');
    expect(snap.autoSun).toBe(true);
    expect(snap.tasks.map((t) => t.id)).toEqual(['t_today', 't_backlog']);

    const todayTask = snap.tasks[0];
    expect(todayTask.isToday).toBe(true);
    expect(todayTask.time12h).toBe('03:30 م');
    expect(todayTask.doneSubtasks).toBe(1);
    expect(todayTask.totalSubtasks).toBe(2);
    expect(todayTask.subtasks).toEqual([
      { id: 's1', title: 'تجميع الأرقام', done: true },
      { id: 's2', title: 'مراجعة نهائية', done: false },
    ]);
    expect(snap.tasks[1].isToday).toBe(false);
  });

  it('emits 5 obligatory prayers excluding sunrise chip and keeps adhanMinutes read-only', () => {
    const nowMs = zonedMinuteToEpochMs(TODAY, 13 * 60 + 15, TZ); // after Dhuhr, before Asr
    const originalAdhans = PRAYERS.map((p) => p.adhanMinutes);

    const snap = buildWidgetSnapshot({
      nowMs, todayIso: TODAY, timeZone: TZ, sunMode: false, autoSun: false,
      prayers: PRAYERS, dailyRhythmPlan: PLAN, tasks: [], resolvedHabits: [], liveBlocks: [],
    });

    expect(snap.prayers.map((p) => p.id)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
    expect(snap.prayers.some((p) => (p.id as string) === 'sunrise')).toBe(false);
    expect(snap.prayers.find((p) => p.id === 'asr')?.isNext).toBe(true);
    expect(snap.prayers.find((p) => p.id === 'dhuhr')?.isPassed).toBe(true);
    expect(snap.prayers.find((p) => p.id === 'fajr')?.time12h).toBe('04:10 ص');
    expect(snap.prayers.find((p) => p.id === 'maghrib')?.time12h).toBe('07:57 م');
    expect(PRAYERS.map((p) => p.adhanMinutes)).toEqual(originalAdhans);
  });

  it('bounds chronological timeline by sleepEpochMs and orders due habits', () => {
    const nowMs = zonedMinuteToEpochMs(TODAY, 16 * 60, TZ);
    const sleepEpochMs = zonedMinuteToEpochMs(TODAY, 23 * 60, TZ);
    const liveBlocks: ScheduleBlock[] = [
      mkBlock({ id: 'b_past', categoryAr: 'اجتماع سابق', startMin: 10 * 60, durationMin: 60 }),
      mkBlock({ id: 'b_now', categoryAr: 'جلسة عمل', startMin: 15 * 60 + 30, durationMin: 90 }),
      mkBlock({ id: 'b_clamp', categoryAr: 'قراءة مسائية', startMin: 22 * 60 + 30, durationMin: 60 }),
      mkBlock({ id: 'b_after_sleep', categoryAr: 'سهر بعد النوم', startMin: 23 * 60 + 15, durationMin: 30 }),
    ];
    const resolvedHabits: ResolvedHabitPlacement[] = [
      mkHabit('h_late', '📖 ورد المساء', 20 * 60 + 30, false, true),
      mkHabit('h_early', '💧 ماء الصباح', 8 * 60, true, true),
      mkHabit('h_not_due', '🏃 جري', 18 * 60, false, false),
    ];
    const tasks: DayTask[] = [
      mkTask({ id: 't_18', title: 'مكالمة', scheduledDate: TODAY, scheduledTime: '18:00', durationMin: 30 }),
      mkTask({ id: 't_late', title: 'متأخرة', scheduledDate: TODAY, scheduledTime: '23:30', durationMin: 15 }),
    ];

    const snap = buildWidgetSnapshot({
      nowMs, todayIso: TODAY, timeZone: TZ, sunMode: true, autoSun: false,
      prayers: PRAYERS, dailyRhythmPlan: PLAN, tasks, resolvedHabits, liveBlocks,
    });

    expect(snap.sleepEpochMs).toBe(sleepEpochMs);
    expect(snap.habits.map((h) => h.id)).toEqual(['h_early', 'h_late']);
    expect(snap.habits[0].completed).toBe(true);

    expect(snap.timeline.map((i) => i.id)).toEqual(['b_now', 'task_t_18', 'habit_h_late', 'b_clamp']);
    expect(snap.timeline[0].isNow).toBe(true);
    expect(snap.timeline[3].endEpochMs).toBe(sleepEpochMs);
    expect(snap.timeline.every((i) => i.startEpochMs < sleepEpochMs && i.endEpochMs <= sleepEpochMs)).toBe(true);
    expect(snap.nowCard?.title).toBe('جلسة عمل');

    const snap2 = buildWidgetSnapshot({
      nowMs: nowMs + 5000, todayIso: TODAY, timeZone: TZ, sunMode: true, autoSun: false,
      prayers: PRAYERS, dailyRhythmPlan: PLAN, tasks, resolvedHabits, liveBlocks,
    });
    expect(widgetSnapshotSignature(snap)).toBe(widgetSnapshotSignature(snap2));
  });

  it('attaches optional emojiKey on task, habit, timeline, and nowCard items while keeping v: 1', () => {
    const nowMs = zonedMinuteToEpochMs(TODAY, 15 * 60, TZ);
    const snap = buildWidgetSnapshot({
      nowMs, todayIso: TODAY, timeZone: TZ, sunMode: false, autoSun: false,
      prayers: PRAYERS, dailyRhythmPlan: PLAN,
      tasks: [mkTask({ id: 't1', title: 'تمرين', emoji: '🏋🏽‍♂️', scheduledDate: TODAY, scheduledTime: '16:00', durationMin: 30 })],
      resolvedHabits: [mkHabit('h1', '📖 قراءة', 17 * 60)],
      liveBlocks: [mkBlock({ id: 'b1', categoryAr: 'اجتماع', emojiPair: '💼', startMin: 15 * 60, durationMin: 30 })],
    });
    expect(snap.v).toBe(1);
    expect(snap.tasks[0].emojiKey).toBe('1f3cb');
    expect(snap.habits[0].emojiKey).toBe('1f4d6');
    expect(snap.timeline.find((i) => i.id === 'b1')?.emojiKey).toBe('1f4bc');
    expect(snap.timeline.find((i) => i.id === 'task_t1')?.emojiKey).toBe('1f3cb');
    expect(snap.nowCard?.emojiKey).toBe('1f4bc');
  });

  it('keeps neutral habits in the habit widget and out of the timeline', () => {
    const paused = mkHabit('paused', 'قراءة', 18 * 60, false, false);
    const done = mkHabit('done', 'تمرين', 19 * 60, true);
    const skipped = mkHabit('skipped', 'مشي', 20 * 60);
    skipped.habit.dayOutcomes = { [TODAY]: 'skipped' };
    const fasting = mkHabit('fasting', 'جري', 17 * 60, false, false);
    fasting.habit.skipOnFasting = true;
    const input = {
      nowMs: zonedMinuteToEpochMs(TODAY, 15 * 60, TZ), todayIso: TODAY, timeZone: TZ,
      sunMode: false, autoSun: false, prayers: PRAYERS, tasks: [], resolvedHabits: [paused, done, skipped, fasting],
      liveBlocks: [mkBlock({ id: 'habit_skipped', categoryAr: 'مشي', startMin: 20 * 60, durationMin: 20 })],
    };
    const snapshot = buildWidgetSnapshot({ ...input, dailyRhythmPlan: PLAN });
    expect(snapshot.habits).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'skipped', state: 'skipped', completed: false, startMin: null, labelAr: 'تم تخطي اليوم' }),
      expect.objectContaining({ id: 'done', state: 'done', completed: true }),
    ]));
    expect(snapshot.timeline.map((item) => item.id)).toEqual(['habit_done']);
    const whileFasting = buildWidgetSnapshot({ ...input, dailyRhythmPlan: { ...PLAN, isFastingToday: true } });
    expect(whileFasting.habits.find((item) => item.id === 'fasting')?.state).toBe('skipped');
    const withPause = buildWidgetSnapshot({
      ...input,
      dailyRhythmPlan: { ...PLAN, habitPause: { kind: 'travel', startDate: TODAY, endDate: TODAY } },
    });
    expect(withPause.habits).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'paused', state: 'paused', pauseKind: 'travel', completed: false, startMin: null }),
    ]));
    expect(withPause.timeline.map((item) => item.id)).toEqual(['habit_done']);
  });

  it('populates hydration and nextDose health fields cleanly without breaking paused/skipped habits', () => {
    const safeAt = zonedMinuteToEpochMs(TODAY, 14 * 60, TZ);
    const snap = buildWidgetSnapshot({
      nowMs: zonedMinuteToEpochMs(TODAY, 12 * 60, TZ), todayIso: TODAY, timeZone: TZ,
      sunMode: false, autoSun: false, prayers: PRAYERS, dailyRhythmPlan: PLAN,
      tasks: [], resolvedHabits: [], liveBlocks: [],
      hydration: { count: 5, goal: 10 },
      nextDose: {
        medicationId: 'med_a', name: 'فيتامين د', doseTime24: '14:30',
        earliestSafeDoseAtMs: safeAt, remainingDoses: 2, taken: false,
      },
    });
    expect(snap.hydration).toEqual({ count: 5, goal: 10, dateIso: TODAY });
    expect(snap.nextDose).toEqual({
      medicationId: 'med_a', name: 'فيتامين د', doseTime24: '14:30', time12h: '02:30 م',
      occurrenceKey: `med_med_a_${TODAY}_870`, earliestSafeDoseAtMs: safeAt,
      remainingDoses: 2, taken: false, canUndo: false,
    });
  });

  it('derives live nextDose (earliestSafeDoseAtMs & undo) from medications and respects lifeProfile.habitPause', () => {
    const nowMs = zonedMinuteToEpochMs(TODAY, 12 * 60, TZ);
    const takenAtMs = zonedMinuteToEpochMs(TODAY, 8 * 60, TZ);
    const med = {
      id: 'm_live', name: 'أوميجا 3', time24: '08:00', times24: ['08:00', '14:00'], doseNote: '', takenDateKey: '', calendarEventId: '',
      takenDates: [], doseLog: { [TODAY]: ['08:00'] },
      doseLedger: { [`${TODAY}|08:00`]: { dateKey: TODAY, doseKey: '08:00', takenAtMs } }, minimumDoseIntervalMinutes: 420,
    };
    const snap = buildWidgetSnapshot({
      nowMs, todayIso: TODAY, timeZone: TZ, sunMode: false, autoSun: false,
      prayers: PRAYERS, dailyRhythmPlan: PLAN, tasks: [], resolvedHabits: [mkHabit('h_pause', '📖 ورد', 16 * 60, false, false)], liveBlocks: [],
      hydration: { count: 4, goal: 9 }, medications: [med],
      lifeProfile: { ...DEFAULT_LIFE_PROFILE, habitPause: { kind: 'travel', startDate: TODAY, endDate: TODAY } },
    });
    expect(snap.hydration).toEqual({ count: 4, goal: 9, dateIso: TODAY });
    expect(snap.habits[0]).toMatchObject({ id: 'h_pause', state: 'paused', pauseKind: 'travel' });
    expect(snap.nextDose).toEqual({
      medicationId: 'm_live', name: 'أوميجا 3', doseTime24: '14:00', time12h: '02:00 م',
      occurrenceKey: `med_m_live_${TODAY}_840`, earliestSafeDoseAtMs: takenAtMs + 420 * 60_000, remainingDoses: 1, taken: false, canUndo: false,
    });
    const allTaken = buildWidgetSnapshot({
      nowMs, todayIso: TODAY, timeZone: TZ, sunMode: false, autoSun: false, prayers: PRAYERS, dailyRhythmPlan: PLAN, tasks: [], resolvedHabits: [], liveBlocks: [],
      medications: [{
        ...med, doseLog: { [TODAY]: ['08:00', '14:00'] },
        doseLedger: { ...med.doseLedger, [`${TODAY}|14:00`]: { dateKey: TODAY, doseKey: '14:00', takenAtMs: takenAtMs + 21_600_000 } },
      }],
    });
    expect(allTaken.nextDose).toMatchObject({ medicationId: 'm_live', doseTime24: '14:00', remainingDoses: 0, taken: true, canUndo: true });
  });
});

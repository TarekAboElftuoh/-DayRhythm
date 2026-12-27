import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayTask, DynamicHabit, ScheduleBlock } from '../types/dayrhythm';
import { ISO, linked, plan, prayers, profile } from '../engines/rhythm/magnetFixtures.test-helpers';
import { resolveHabitsForDay } from '../engines/rhythm/resolveHabits';
import { selectTimedDayTasksOn } from '../engines/rhythm/dayTaskTimeline';
import { planTodayDefer } from '../engines/rhythm/deferToday';
import { buildLockedIntervalsAndBlocks } from '../engines/rhythm/timelineIntervals';
import { spawnNextInstance } from '../components/dashboard/dayTaskRecurrence';
import { migrateDayTask, toDoc } from '../components/dashboard/dayTaskModel';
import { deferItemToday, deferOnGrid, isDeferWaitingForCalendar, isTodayDeferReady, registerTodayDefer, type TodayDeferCtx } from './todayDefer';

const TOMORROW = '2026-12-02';
/** Fixture day is read as UTC: Dhuhr 12:00, protected from 11:55, over at 12:20. Bedtime 23:00. */
const at = (min: number) => Date.parse(`${ISO}T00:00:00Z`) + min * 60_000;
const habit = (over: Partial<DynamicHabit> = {}): DynamicHabit =>
  ({ id: 'h1', title: '📖 ورد', status: 'active', anchor: 'duha', durationMin: 20, completedDates: [], fixedTime24: '10:00', ...over });
const task = (over: Partial<DayTask> = {}): DayTask => ({
  id: 't1', title: 'مكالمة', completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1,
  scheduledDate: ISO, scheduledTime: '10:00', durationMin: 30, ...over,
});
const event = (over: Partial<ScheduleBlock> = {}) =>
  ({ id: 'gcal_primary_e1', source: 'google_calendar', startMin: 600, durationMin: 30, completed: false, deleted: false, ...over }) as ScheduleBlock;

const placementsOn = (habits: DynamicHabit[], iso: string) =>
  resolveHabitsForDay({ habits, prayers, plan, profile, todayIso: iso, timeZone: 'UTC' });

function setup(o: { habits?: DynamicHabit[]; tasks?: DayTask[]; blocks?: ScheduleBlock[] } = {}) {
  const state = { habits: o.habits ?? [], tasks: o.tasks ?? [] };
  const moveBlock = vi.fn();
  const ctx: TodayDeferCtx = {
    timeZone: 'UTC', todayIso: ISO, weekday: 2, prayers, plan, profile,
    liveBlocks: o.blocks ?? [], tasks: state.tasks, timedTasks: selectTimedDayTasksOn(state.tasks, ISO),
    resolvedHabits: placementsOn(state.habits, ISO), getHabits: () => state.habits,
    updateHabit: (id, patch) => { state.habits = state.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)); },
    patchTask: (id, changes) => { state.tasks = state.tasks.map((t) => (t.id === id ? { ...t, ...changes } : t)); },
    moveBlock,
  };
  return { ctx, state, moveBlock };
}
const startOn = (habits: DynamicHabit[], iso: string) => placementsOn(habits, iso)[0].slot?.startMin;

describe('planTodayDefer', () => {
  const { collisionIntervals: intervals } = buildLockedIntervalsAndBlocks(prayers, plan, profile, 2);
  const plan1 = (startMin: number, durationMin: number, deferMin: number, tapMin = startMin) =>
    planTodayDefer({ startMin, durationMin, deferMin, tapMin, intervals });

  it('moves by exactly D when nothing is in the way', () => expect(plan1(600, 30, 15)).toEqual({ startMin: 615 }));
  it('goes right after a prayer it lands in', () => expect(plan1(715, 10, 10)).toEqual({ startMin: 740, afterPrayerAr: 'dhuhr' }));
  it('goes after the prayer when the whole item does not fit before it', () => {
    expect(plan1(680, 30, 10)).toEqual({ startMin: 740, afterPrayerAr: 'dhuhr' });
    expect(plan1(675, 30, 10)).toEqual({ startMin: 685 });
  });
  it('treats the protected minutes before the adhan as part of the prayer', () =>
    expect(plan1(700, 5, 12)?.startMin).toBe(740));
  it('counts from the tap when the answer was late, so the new start is never past', () => {
    expect(plan1(600, 10, 10, 602)?.startMin).toBe(610);
    expect(plan1(600, 10, 10, 625)?.startMin).toBe(635);
  });
  it('finds no slot when only sleep is left', () => expect(plan1(1360, 30, 15)).toBeNull());
});

describe('deferOnGrid', () => {
  it('moves a habit today and leaves tomorrow and its own schedule alone', () => {
    const { ctx, state } = setup({ habits: [habit()] });
    expect(deferOnGrid(ctx, { habitId: 'h1', occurrenceKey: `habit_h1_${ISO}_600` }, 15, at(600), at(600))).toEqual({ startMin: 615 });
    expect(startOn(state.habits, ISO)).toBe(615);
    expect(startOn(state.habits, TOMORROW)).toBe(600);
    expect(state.habits[0]).toMatchObject({ fixedTime24: '10:00', anchor: 'duha', durationMin: 20 });
    expect(Object.keys(state.habits[0].dailyOverrides ?? {})).toEqual([ISO]);
  });

  it('keeps the prayer link of a linked habit for the following days', () => {
    const { ctx, state } = setup({ habits: [linked('h1', 'dhuhr', 'after')] });
    const before = startOn(state.habits, ISO)!;
    expect(deferOnGrid(ctx, { habitId: 'h1' }, 15, at(before), at(before))?.startMin).toBe(before + 15);
    expect(startOn(state.habits, TOMORROW)).toBe(before);
    expect(state.habits[0].magnet).toEqual({ period: 'dhuhr', edge: 'after' });
  });

  it('puts a habit, a task and an event after the prayer they would run into', () => {
    const s = setup({
      habits: [habit({ fixedTime24: '11:30' })], tasks: [task({ scheduledTime: '11:20' })], blocks: [event({ startMin: 680 })],
    });
    expect(deferOnGrid(s.ctx, { habitId: 'h1' }, 15, at(690), at(690))).toEqual({ startMin: 740, afterPrayerAr: 'dhuhr' });
    expect(deferOnGrid(s.ctx, { dayTaskId: 't1' }, 10, at(680), at(680))).toEqual({ startMin: 740, afterPrayerAr: 'dhuhr' });
    expect(deferOnGrid(s.ctx, { blockId: 'gcal_primary_e1' }, 10, at(680), at(680))).toEqual({ startMin: 740, afterPrayerAr: 'dhuhr' });
    expect(s.state.tasks[0].scheduledTime).toBe('12:20');
    expect(s.moveBlock).toHaveBeenCalledWith('gcal_primary_e1', ISO, 740);
    expect(prayers.map((p) => p.adhanMinutes)).toEqual([270, 360, 720, 915, 1080, 1170]);
    expect(profile.prayerDurations).toEqual({ fajr: 40, dhuhr: 20, asr: 20, maghrib: 20, isha: 20, jumuah: 50 });
  });

  it('moves a task and an event by D, from the ids a phone alarm carries', () => {
    const s = setup({ tasks: [task()], blocks: [event()] });
    expect(deferOnGrid(s.ctx, { alarmId: `daytask_${ISO}_t1_600` }, 10, at(600), at(601))?.startMin).toBe(610);
    expect(s.state.tasks[0]).toMatchObject({ scheduledDate: ISO, scheduledTime: '10:10' });
    expect(deferOnGrid(s.ctx, { alarmId: `event_${ISO}_gcal_primary_e1_600` }, 15, at(600), at(601))?.startMin).toBe(615);
  });

  it('finds an event from its occurrence key alone', () => {
    const s = setup({ blocks: [event()] });
    expect(deferOnGrid(s.ctx, { occurrenceKey: `gcal_primary_e1_${ISO}_600` }, 10, at(600), at(600))?.startMin).toBe(610);
  });

  it('drops a live prayer link that would pin the task to its old time', () => {
    const s = setup({ tasks: [task({ prayerAnchor: { ref: 'dhuhr', edge: 'after', offsetMin: 5 } as DayTask['prayerAnchor'] })] });
    deferOnGrid(s.ctx, { dayTaskId: 't1' }, 10, at(600), at(600));
    expect(s.state.tasks[0]).toMatchObject({ scheduledTime: '10:10', prayerAnchor: null });
  });

  it('never moves medicine, prayers, sun sessions, other days, or an item that already moved', () => {
    const s = setup({ habits: [habit()], blocks: [event({ id: 'prayer_dhuhr', source: 'prayer' }), event({ id: 'sunlight_morning', source: undefined })] });
    const none = (ref: Parameters<typeof deferOnGrid>[1], tap = at(600)) => expect(deferOnGrid(s.ctx, ref, 10, tap, tap)).toBeNull();
    none({ medicationId: 'm1', habitId: 'h1' });
    none({ blockId: 'prayer_dhuhr' });
    none({ blockId: 'sunlight_morning' });
    none({ habitId: 'h1', occurrenceKey: 'habit_h1_2026-11-30_600' });
    none({ habitId: 'h1', occurrenceKey: `habit_h1@2026-11-30_${ISO}_600` });
    none({ habitId: 'h1', occurrenceKey: `habit_h1_${ISO}_585` });
    none({ habitId: 'h1' }, at(600) - 86_400_000);
    expect(s.state.habits[0].dailyOverrides).toBeUndefined();
  });

  it('leaves the item alone when a phone snooze is read after its repeat already rang', () => {
    const s = setup({ tasks: [task()] });
    expect(deferOnGrid(s.ctx, { dayTaskId: 't1' }, 10, at(600), at(700))).toBeNull();
    expect(s.state.tasks[0].scheduledTime).toBe('10:00');
  });
});

describe('repeating task', () => {
  const daily = task({ recurrence: { freq: 'daily', interval: 1 }, dueDate: ISO });
  const defer = (t: DayTask, tap: number) => {
    const s = setup({ tasks: [t] });
    deferOnGrid(s.ctx, { dayTaskId: 't1' }, 10, at(tap), at(tap));
    return s.state.tasks[0];
  };

  it('returns to its own time tomorrow, after two defers and a cloud round trip', () => {
    const twice = defer(defer(daily, 600), 610);
    expect(twice.scheduledTime).toBe('10:20');
    const synced = migrateDayTask(toDoc(twice), 't1');
    expect(spawnNextInstance({ ...synced, completed: true }, [synced], ISO, 5)).toMatchObject({ scheduledDate: TOMORROW, scheduledTime: '10:00' });
  });

  it('keeps a time the user set by hand after the defer', () => {
    const edited = { ...defer(daily, 600), scheduledTime: '17:00', completed: true };
    expect(spawnNextInstance(edited, [edited], ISO, 5)?.scheduledTime).toBe('17:00');
  });
});

describe('registry', () => {
  beforeEach(() => vi.useRealTimers());
  it('does nothing until the app is ready', () => {
    expect(isTodayDeferReady()).toBe(false);
    expect(deferItemToday({ habitId: 'h1' }, 10)).toBeNull();
    const release = registerTodayDefer(() => setup().ctx);
    expect(isTodayDeferReady()).toBe(true);
    const missing = { occurrenceKey: `gcal_primary_e9_${ISO}_600` };
    expect(isDeferWaitingForCalendar(missing, Date.now() + 60_000)).toBe(true);
    expect(isDeferWaitingForCalendar(missing, Date.now() - 1)).toBe(false);
    expect(isDeferWaitingForCalendar({ habitId: 'h1' }, Date.now() + 60_000)).toBe(false);
    release();
    expect(isTodayDeferReady()).toBe(false);
  });
});

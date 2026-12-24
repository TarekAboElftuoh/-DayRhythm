import type { DailyRhythmPlan, DayTask, DynamicHabit, HabitSunSessions, LifeProfile, PrayerTimeItem, ResolvedHabitPlacement, ScheduleBlock } from '../types/dayrhythm';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { parseDayTaskAlarmId, type TimedDayTask } from '../engines/rhythm/dayTaskTimeline';
import { deferTaskPatch, planTodayDefer, type DeferSlot } from '../engines/rhythm/deferToday';
import { buildHabitMovePatch, type HabitMovePatch } from '../engines/rhythm/habitMovePatch';
import { resolvePinnedSlots } from '../engines/rhythm/habitPriority';
import { mapMinutesToHabitAnchor } from '../engines/rhythm/timelineHelpers';
import { buildLockedIntervalsAndBlocks } from '../engines/rhythm/timelineIntervals';

/** What a snoozed alert says about its item. Native rows carry only the ids they have. */
export interface DeferRef {
  habitId?: string;
  dayTaskId?: string;
  blockId?: string;
  medicationId?: string;
  occurrenceKey?: string;
  alarmId?: string;
}

export interface TodayDeferCtx {
  timeZone: string;
  todayIso: string;
  weekday?: number;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  sunSessions?: HabitSunSessions;
  liveBlocks: ScheduleBlock[];
  timedTasks: TimedDayTask[];
  tasks: readonly DayTask[];
  resolvedHabits: ResolvedHabitPlacement[];
  getHabits: () => DynamicHabit[];
  updateHabit: (id: string, patch: HabitMovePatch) => void;
  patchTask: (id: string, changes: Partial<DayTask>) => void;
  moveBlock: (blockId: string, dateIso: string, startMin: number) => void;
}

/** Event id from the card itself, its occurrence key (`id_date_minute`) or the phone's alarm id (`event_date_id_minute`). */
const blockIdOf = (ref: DeferRef): string | undefined =>
  ref.blockId || /^event_\d{4}-\d{2}-\d{2}_(.+)_\d+$/.exec(ref.alarmId ?? '')?.[1]
  || /^(.+)_\d{4}-\d{2}-\d{2}_\d+$/.exec(ref.occurrenceKey ?? '')?.[1];

/** False when the alert belongs to another day, or its item has already moved since it rang. */
function isCurrentOccurrence(ref: DeferRef, todayIso: string, startMin: number): boolean {
  return [ref.occurrenceKey, ref.alarmId].every((key) => {
    if (!key) return true;
    const date = /_(\d{4}-\d{2}-\d{2})_/.exec(key)?.[1];
    if (date && date !== todayIso) return false;
    // Linked habits use minute 0 for the whole day.
    const minute = date ? Number(/_(\d+)$/.exec(key)?.[1] ?? 0) : 0;
    return minute === 0 || minute === startMin;
  });
}

/** Moves the alert's habit, task or event forward today only. null = it is not a movable item, or nothing fits. */
export function deferOnGrid(ctx: TodayDeferCtx, ref: DeferRef, minutes: number, atMs: number, nowMs = Date.now()): DeferSlot | null {
  if (ref.medicationId || !(minutes > 0)) return null;
  const { todayIso, prayers, plan, profile, timeZone } = ctx;
  if (getDateIsoInTimeZone(timeZone, new Date(atMs)) !== todayIso) return null;
  const { collisionIntervals: intervals } = buildLockedIntervalsAndBlocks(prayers, plan, profile, ctx.weekday);
  const slotFor = (startMin: number, durationMin: number): DeferSlot | null => {
    if (!isCurrentOccurrence(ref, todayIso, startMin)) return null;
    const slot = planTodayDefer({
      startMin, durationMin, deferMin: minutes, intervals,
      tapMin: getNowMinutesInTimeZone(timeZone, new Date(atMs)),
    });
    // A phone snooze read late: its own repeat has already rung.
    return slot && slot.startMin > getNowMinutesInTimeZone(timeZone, new Date(nowMs)) ? slot : null;
  };

  const habitId = ref.habitId || (ref.blockId?.startsWith('habit_') ? ref.blockId.slice('habit_'.length) : '');
  if (habitId) {
    // "habit@date" is last night's habit after midnight; today's own slot must stay.
    if (`${ref.occurrenceKey ?? ''}${ref.alarmId ?? ''}`.includes(`${habitId}@`)) return null;
    const placed = ctx.resolvedHabits.find((r) => r.habit.id === habitId);
    const habit = ctx.getHabits().find((h) => h.id === habitId);
    if (!placed?.slot || placed.completedToday || !habit) return null;
    const durationMin = placed.slot.endMin - placed.slot.startMin;
    const slot = slotFor(placed.slot.startMin, habit.reminderOnly ? 0 : durationMin);
    if (!slot) return null;
    const patch = buildHabitMovePatch(habit, 'today', {
      startMin: slot.startMin, durationMin, mode: 'move',
      suggestedAnchor: mapMinutesToHabitAnchor(slot.startMin, prayers, plan),
    }, todayIso, nowMs);
    const habits = ctx.getHabits().map((h) => (h.id === habitId ? { ...h, ...patch } : h));
    // An exclusive habit on that slot would silence this one: keep the plain snooze instead.
    const pinned = resolvePinnedSlots({ todayIso, weekday: ctx.weekday, prayers, plan, profile, habits, sunSessions: ctx.sunSessions });
    if (pinned.get(habitId)?.blocked) return null;
    ctx.updateHabit(habitId, patch);
    const saved = ctx.getHabits().find((h) => h.id === habitId)?.dailyOverrides?.[todayIso]?.startMin;
    return saved === slot.startMin ? slot : null;
  }

  const taskId = ref.dayTaskId || parseDayTaskAlarmId(ref.occurrenceKey) || parseDayTaskAlarmId(ref.alarmId);
  if (taskId) {
    const timed = ctx.timedTasks.find((t) => t.id === taskId);
    const task = ctx.tasks.find((t) => t.id === taskId);
    if (!timed || timed.completed || !task) return null;
    const slot = slotFor(timed.startMin, timed.durationMin ?? 0);
    if (slot) ctx.patchTask(taskId, deferTaskPatch(task, todayIso, slot.startMin));
    return slot;
  }

  const blockId = blockIdOf(ref);
  const block = blockId ? ctx.liveBlocks.find((b) => b.id === blockId) : undefined;
  if (!block || block.deleted || block.completed || block.isAllDay || block.isMidnightTail) return null;
  if (block.source !== 'google_calendar' && block.source !== 'creative') return null;
  const slot = slotFor(block.startMin, block.durationMin);
  if (slot) ctx.moveBlock(block.id, todayIso, slot.startMin);
  return slot;
}

let current: (() => TodayDeferCtx) | null = null;

export function registerTodayDefer(getCtx: () => TodayDeferCtx): () => void {
  current = getCtx;
  return () => { if (current === getCtx) current = null; };
}

export const isTodayDeferReady = (): boolean => current !== null;

/** After a cold start a snoozed event cannot move until the calendar loads. Pointless once its repeat has rung. */
export const isDeferWaitingForCalendar = (ref: DeferRef, repeatAtMs: number): boolean => {
  const id = blockIdOf(ref);
  return Boolean(current && id?.startsWith('gcal_') && repeatAtMs > Date.now() && !current().liveBlocks.some((b) => b.id === id));
};

export const deferItemToday = (ref: DeferRef, minutes: number, atMs = Date.now()): DeferSlot | null =>
  current ? deferOnGrid(current(), ref, minutes, atMs) : null;

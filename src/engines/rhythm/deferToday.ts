/** Today-only defer by a duration: moves one item forward and never leaves it inside a prayer or protected rest. Pure. */
import type { DayTask, DeferredFrom } from '../../types/rhythm/dayTask';
import { formatMinutes24h } from '../prayer/formatting';
import type { DayTaskSchedulePatch } from './dayTaskTimeline';
import { sanitizePrayerAnchor } from '../../utils/waveOneSyncFields';
import { findLockedCollision } from './timelineIntervals';
import type { LockedInterval } from './timelineTypes';

const DAY_MIN = 1440;
/** A tap within this many minutes of the start still counts from the start, so +15 means exactly +15. */
const PROMPT_TAP_MIN = 2;

export interface DeferSlot {
  startMin: number;
  /** Set when a prayer pushed the item past itself. */
  afterPrayerAr?: string;
}

/**
 * Start for an item deferred by `deferMin`. A slot that touches a prayer, or that cannot hold the whole item
 * before it, becomes the minute that prayer ends. null = no room left before sleep or midnight.
 */
export function planTodayDefer(p: {
  startMin: number;
  durationMin: number;
  deferMin: number;
  /** Minute of day the user tapped defer. */
  tapMin: number;
  intervals: LockedInterval[];
}): DeferSlot | null {
  const need = Math.max(1, p.durationMin);
  let startMin = (p.tapMin - p.startMin > PROMPT_TAP_MIN ? p.tapMin : p.startMin) + p.deferMin;
  let afterPrayerAr: string | undefined;
  for (let guard = 0; guard < 32; guard++) {
    if (startMin + need > DAY_MIN) return null;
    const hit = findLockedCollision(startMin, startMin + need, p.intervals);
    if (!hit) return { startMin, ...(afterPrayerAr ? { afterPrayerAr } : {}) };
    if (hit.kind === 'prayer') afterPrayerAr = hit.labelAr ?? 'الصلاة';
    startMin = hit.endMin;
  }
  return null;
}

const liveDeferral = (task: DayTask): DeferredFrom | undefined =>
  task.deferredFrom && !task.prayerAnchor && task.deferredFrom.movedTo === (task.scheduledTime ?? '') ? task.deferredFrom : undefined;

/**
 * Makes a schedule change count for this occurrence only: a repeating task remembers its own time.
 * On today's grid a live prayer link would override the new clock time, so it is dropped.
 */
export function todayOnlyTaskPatch(task: DayTask, changes: DayTaskSchedulePatch, todayIso: string): Partial<DayTask> {
  const movedTo = changes.scheduledTime ?? '';
  const from = liveDeferral(task) ?? task;
  return {
    ...changes,
    ...(task.prayerAnchor && changes.scheduledDate === todayIso ? { prayerAnchor: null } : {}),
    ...(task.recurrence ? {
      deferredFrom: {
        movedTo,
        ...(from.scheduledTime ? { scheduledTime: from.scheduledTime } : {}),
        ...(from.prayerAnchor ? { prayerAnchor: { ...from.prayerAnchor } } : {}),
      },
    } : {}),
  };
}

/** A drag, "to tray" or auto-place gives the task its own time, so its live prayer link must not win over it. */
export function gridTaskPatch(task: DayTask | undefined, changes: DayTaskSchedulePatch): Partial<DayTask> {
  const date = changes.scheduledDate ?? task?.scheduledDate;
  // Moving to another day keeps the link: it finds that day's prayer.
  // Undo carries the link itself.
  if (changes.prayerAnchor) return { ...changes, deferredFrom: undefined };
  // A repeating task moved before still remembers its link: every further move must hand that memory on.
  const linked = task?.prayerAnchor || task?.deferredFrom?.prayerAnchor;
  if (!task || !linked || !date || date !== task.scheduledDate) return changes;
  return todayOnlyTaskPatch(task, { ...changes, scheduledDate: date }, date);
}

export const deferTaskPatch = (task: DayTask, todayIso: string, startMin: number): Partial<DayTask> =>
  todayOnlyTaskPatch(task, { scheduledDate: todayIso, scheduledTime: formatMinutes24h(startMin), rolledOver: undefined }, todayIso);

type TaskEntry<C> = { readonly id: string; readonly changes: C };

/** Batch form for the defer and cascade buttons. `undo` puts back the exact earlier schedule, prayer link included. */
export function shiftTasksToday(tasks: readonly DayTask[], entries: ReadonlyArray<TaskEntry<DayTaskSchedulePatch>>, todayIso: string) {
  const patches: TaskEntry<Partial<DayTask>>[] = [];
  const undo: TaskEntry<Partial<DayTask>>[] = [];
  for (const { id, changes } of entries) {
    const task = tasks.find((t) => t.id === id);
    if (!task) continue;
    const { scheduledDate, scheduledTime, prayerAnchor, rolledOver, deferredFrom } = task;
    patches.push({ id, changes: todayOnlyTaskPatch(task, changes, todayIso) });
    undo.push({ id, changes: { scheduledDate, scheduledTime, prayerAnchor, rolledOver, deferredFrom } });
  }
  return { patches, undo };
}

/** A deferred occurrence left open returns to its own time when it rolls to the next day. */
export function endTodayDefer(task: DayTask): DayTask {
  const from = liveDeferral(task);
  return from ? { ...task, scheduledTime: from.scheduledTime, prayerAnchor: from.prayerAnchor, deferredFrom: undefined } : task;
}

/** Time the next occurrence takes: the one from before today's defer, unless the user set a new time since. */
export const seriesTime = (task: DayTask): Pick<DayTask, 'scheduledTime' | 'prayerAnchor'> => liveDeferral(task) ?? task;

export function sanitizeDeferredFrom(raw: unknown): DeferredFrom | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.movedTo !== 'string') return undefined;
  const anchor = sanitizePrayerAnchor(r.prayerAnchor);
  return {
    movedTo: r.movedTo,
    ...(typeof r.scheduledTime === 'string' && r.scheduledTime ? { scheduledTime: r.scheduledTime } : {}),
    ...(anchor ? { prayerAnchor: anchor } : {}),
  };
}

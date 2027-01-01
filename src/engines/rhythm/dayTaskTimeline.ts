/** Scheduled DayTasks → timeline/alert selectors and schedule patches, plus Fixed-Anchor nudge. Pure. */
import type { TaskRolloverMode } from '../../types/rhythm/dayTask';
import type { PrayerAnchor } from '../../types/rhythm/waveOne';
import { formatMinutes24h } from '../prayer/formatting';
import { resolvePrayerAnchorMinutes, type PrayerAnchorContext } from './prayerAnchorResolver';
import { urgencyOf, type TaskUrgency } from './distributeOrder';
import { findLockedCollision } from './timelineIntervals';
import type { LockedInterval } from './timelineTypes';

export interface DayTaskLike extends TaskUrgency {
  id: string;
  title: string;
  completed: boolean;
  scheduledDate?: string;
  scheduledTime?: string;
  prayerAnchor?: PrayerAnchor | null;
  durationMin?: number;
  allowOverlap?: boolean;
  rolledOver?: boolean;
  gridVisibility?: 'system' | 'hidden';
  emoji?: string;
}

export interface TimedDayTask extends TaskUrgency {
  id: string;
  title: string;
  emoji?: string;
  startMin: number;
  durationMin?: number;
  allowOverlap?: boolean;
  prayerAnchor?: PrayerAnchor | null;
  gridVisibility?: 'system' | 'hidden';
  completed: boolean;
}

/** Open task on a date with no active time. `requestedStartMin` is a rolled-over task's old time. */
export interface UntimedDayTask extends TaskUrgency {
  id: string;
  title: string;
  emoji?: string;
  durationMin?: number;
  requestedStartMin: number | null;
  rolledOver?: boolean;
  gridVisibility?: 'system' | 'hidden';
}

export interface DayTaskSchedulePatch {
  scheduledDate?: string;
  scheduledTime?: string;
  durationMin?: number;
  rolledOver?: undefined;
  /** Only undo sets it: the prayer link the move took away. */
  prayerAnchor?: PrayerAnchor;
}

export interface AnchorLike {
  kind: string;
  startMin: number;
  endMin: number;
  labelAr?: string;
}

function parseTimeMin(t: string | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? '');
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

/** A rolled-over time is only a hint unless the user chose `keep_time`. Prayer anchors resolve live against prayers. */
function activeStartMin(t: DayTaskLike, mode: TaskRolloverMode, prayerCtx?: PrayerAnchorContext): number | null {
  if (t.rolledOver === true && mode !== 'keep_time') return null;
  if (t.prayerAnchor && prayerCtx) {
    const resolved = resolvePrayerAnchorMinutes(t.prayerAnchor, prayerCtx);
    if (resolved !== null) return resolved;
  }
  return parseTimeMin(t.scheduledTime);
}

export function selectTimedDayTasksOn(
  tasks: DayTaskLike[],
  dateIso: string,
  rolloverMode: TaskRolloverMode = 'tray',
  prayerCtx?: PrayerAnchorContext,
): TimedDayTask[] {
  const out: TimedDayTask[] = [];
  for (const t of tasks) {
    if (t.scheduledDate !== dateIso) continue;
    const startMin = activeStartMin(t, rolloverMode, prayerCtx);
    if (startMin === null) continue;
    out.push({
      id: t.id, title: t.title, emoji: t.emoji, startMin, durationMin: t.durationMin,
      completed: t.completed, allowOverlap: t.allowOverlap, ...urgencyOf(t),
      ...(t.prayerAnchor ? { prayerAnchor: t.prayerAnchor } : {}),
      ...(t.gridVisibility ? { gridVisibility: t.gridVisibility } : {}),
    });
  }
  return out;
}

/** Default-mode shim for the dashboard and tomorrow model until WS-A passes the rollover mode. */
export const selectTimedDayTasksToday = (tasks: DayTaskLike[], todayIso: string, prayerCtx?: PrayerAnchorContext): TimedDayTask[] =>
  selectTimedDayTasksOn(tasks, todayIso, 'tray', prayerCtx);

export function selectUntimedDayTasksOn(
  tasks: DayTaskLike[],
  dateIso: string,
  rolloverMode: TaskRolloverMode = 'tray',
  prayerCtx?: PrayerAnchorContext,
): UntimedDayTask[] {
  const out: UntimedDayTask[] = [];
  for (const t of tasks) {
    if (t.scheduledDate !== dateIso || t.completed || activeStartMin(t, rolloverMode, prayerCtx) !== null) continue;
    const anchorHint = t.prayerAnchor && prayerCtx ? resolvePrayerAnchorMinutes(t.prayerAnchor, prayerCtx) : null;
    out.push({
      id: t.id, title: t.title, emoji: t.emoji, durationMin: t.durationMin,
      requestedStartMin: anchorHint ?? parseTimeMin(t.scheduledTime), rolledOver: t.rolledOver, ...urgencyOf(t),
      ...(t.gridVisibility ? { gridVisibility: t.gridVisibility } : {}),
    });
  }
  return out;
}

/** Exclude tasks marked `'hidden'` from timeline grid/tray feeds while keeping `'grid'` and `'system'`. */
export const gridTasks = <T extends { gridVisibility?: string }>(l: T[]): T[] =>
  l.filter((t) => t.gridVisibility !== 'hidden');

/** Tasks that may ring or show as up next: one inside a prayer, sleep, Suhoor or nap window stays silent. */
export const ringableDayTasks = (timed: TimedDayTask[], collisionIntervals: LockedInterval[]): TimedDayTask[] =>
  timed.filter((t) => !findLockedCollision(t.startMin, t.startMin + (t.durationMin ?? 0), collisionIntervals));

export const dayTaskAutoPlacePatch = (targetDate: string, time24: string): DayTaskSchedulePatch =>
  ({ scheduledDate: targetDate, scheduledTime: time24, rolledOver: undefined });

export const dayTaskPostponePatch = (targetIso: string): DayTaskSchedulePatch =>
  ({ scheduledDate: targetIso, scheduledTime: undefined, rolledOver: undefined });

export const dayTaskUnplacePatch = (): DayTaskSchedulePatch => ({ scheduledTime: undefined, rolledOver: undefined });

/** Schedule patch restoring or shifting a DayTask to an exact minute on `targetDate` (cascade apply/undo). */
export const dayTaskCascadePatch = (targetDate: string, startMin: number | null): DayTaskSchedulePatch =>
  startMin === null
    ? { scheduledDate: targetDate, scheduledTime: undefined, rolledOver: undefined }
    : { scheduledDate: targetDate, scheduledTime: formatMinutes24h(startMin), rolledOver: undefined };

/**
 * Patch for a timeline move or resize. A point-in-time task (0 min) arrives as 5 min on a plain move
 * (the grid's minimum), so that stays 0 and only the schedule is saved.
 */
export function dayTaskMovePatch(
  targetDate: string, prevDurationMin: number | undefined, nextDurationMin: number, time24: string
): DayTaskSchedulePatch {
  const patch = dayTaskAutoPlacePatch(targetDate, time24);
  return !prevDurationMin && nextDurationMin <= 5 ? patch : { ...patch, durationMin: nextDurationMin };
}

export function anchorHit<A extends AnchorLike>(min: number, anchors: A[]): A | null {
  for (const a of anchors) if (min >= a.startMin && min < a.endMin) return a;
  return null;
}

/** First free `step`-aligned minute after the anchor chain; null when it runs past midnight. */
export function nudgeAfterAnchor(min: number, anchors: AnchorLike[], step = 5): number | null {
  let m = min;
  for (let guard = 0; guard < 64; guard++) {
    const hit = anchorHit(m, anchors);
    if (!hit) return m;
    m = Math.ceil(hit.endMin / step) * step;
    if (m >= 1440) return null;
  }
  return null;
}

/**
 * taskId from `daytask_<YYYY-MM-DD>_<taskId>_<startMin>` (native exact-alarm id)
 * or `daytask_<taskId>_<YYYY-MM-DD>_<startMin>` (web occurrenceKey), else null.
 */
export function parseDayTaskAlarmId(alarmId: string | undefined): string | null {
  const id = alarmId ?? '';
  const m = /^daytask_\d{4}-\d{2}-\d{2}_(.+)_\d+$/.exec(id) ?? /^daytask_(.+)_\d{4}-\d{2}-\d{2}_\d+$/.exec(id);
  return m ? m[1] : null;
}

/** Live completed value comes from the store, never from the (possibly stale/filtered) timeline item. */
export function nextDayTaskCompleted(tasks: Array<{ id: string; completed: boolean }>, id: string): boolean | null {
  const cur = tasks.find((t) => t.id === id);
  return cur ? !cur.completed : null;
}

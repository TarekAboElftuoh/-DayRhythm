/** Timed DayTasks (today + dueTime) → timeline/alert helpers, plus Fixed-Anchor nudge. Pure. */

export interface DayTaskLike {
  id: string;
  title: string;
  completed: boolean;
  dueDate?: string;
  dueTime?: string;
  durationMin?: number;
  rolledOver?: boolean;
  emoji?: string;
}

export interface TimedDayTask {
  id: string;
  title: string;
  emoji?: string;
  startMin: number;
  durationMin?: number;
  completed: boolean;
}

export interface AnchorLike {
  kind: string;
  startMin: number;
  endMin: number;
  labelAr?: string;
}

export function parseDueTimeMin(t: string | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? '');
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

/** Today's timed tasks. Rolled-over tasks are skipped so a stale dueTime never fakes a past/done state. */
export function selectTimedDayTasksToday(tasks: DayTaskLike[], todayIso: string): TimedDayTask[] {
  const out: TimedDayTask[] = [];
  for (const t of tasks) {
    if (t.dueDate !== todayIso || t.rolledOver === true) continue;
    const startMin = parseDueTimeMin(t.dueTime);
    if (startMin === null) continue;
    out.push({ id: t.id, title: t.title, emoji: t.emoji, startMin, durationMin: t.durationMin, completed: t.completed });
  }
  return out;
}

/**
 * Patch for a timeline move or resize. A point-in-time task (0 min) arrives as 5 min on a plain move
 * (the grid's minimum), so that stays 0 and only the time is saved.
 */
export function dayTaskMovePatch(
  prevDurationMin: number | undefined, nextDurationMin: number, dueTime: string
): { dueTime: string; durationMin?: number } {
  if (!prevDurationMin && nextDurationMin <= 5) return { dueTime };
  return { dueTime, durationMin: nextDurationMin };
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

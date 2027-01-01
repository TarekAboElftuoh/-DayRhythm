import type { DayTask, SeriesPhase, TaskRecurrence } from '../../types/rhythm/dayTask';
import { seriesTime } from '../../engines/rhythm/deferToday';

/** Pure DayTask recurrence engine. Deterministic across devices; no I/O. */

const parseIsoUtc = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const toIsoUtc = (dt: Date): string => dt.toISOString().slice(0, 10);

export function addDaysIso(iso: string, days: number): string {
  const dt = parseIsoUtc(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toIsoUtc(dt);
}

const weekdayOfIso = (iso: string): number => parseIsoUtc(iso).getUTCDay();

const daysInMonth = (year: number, month1: number): number =>
  new Date(Date.UTC(year, month1, 0)).getUTCDate();

const formatIso = (year: number, month1: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${String(month1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** Deterministic, date-independent id so two offline devices produce the same row and LWW keeps 1. */
export const nextInstanceId = (t: DayTask): string =>
  `${t.seriesId ?? t.id}~${(t.seq ?? 0) + 1}`;

function nextDailySchedule(baseIso: string, afterIso: string, step: number): string {
  let cur = addDaysIso(baseIso, step);
  while (cur <= afterIso) cur = addDaysIso(cur, step);
  return cur;
}

function nextWeeklySchedule(baseIso: string, afterIso: string, step: number, byWeekday?: number[]): string {
  const baseWd = weekdayOfIso(baseIso);
  const raw = byWeekday?.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) ?? [];
  const weekdays = raw.length ? Array.from(new Set(raw)).sort((a, b) => a - b) : [baseWd];
  const baseWeekSun = addDaysIso(baseIso, -baseWd);

  for (const wd of weekdays) {
    if (wd <= baseWd) continue;
    const candidate = addDaysIso(baseWeekSun, wd);
    if (candidate > afterIso) return candidate;
  }

  for (let weekOffset = step; ; weekOffset += step) {
    for (const wd of weekdays) {
      const candidate = addDaysIso(baseWeekSun, weekOffset * 7 + wd);
      if (candidate > afterIso) return candidate;
    }
  }
}

function nextMonthlySchedule(baseIso: string, afterIso: string, step: number, byMonthDay?: number, firstMonth = 0): string {
  const [yStr, mStr, dStr] = baseIso.split('-');
  const baseYear = Number(yStr);
  const baseMonth = Number(mStr);
  const anchorDay = byMonthDay ?? Number(dStr);

  for (let k = firstMonth; ; k++) {
    const totalMonths = (baseYear * 12 + (baseMonth - 1)) + k * step;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = (totalMonths % 12) + 1;
    const clampedDay = Math.min(anchorDay, daysInMonth(targetYear, targetMonth));
    const candidate = formatIso(targetYear, targetMonth, clampedDay);
    if (candidate > afterIso) return candidate;
  }
}

/** Next occurrence YYYY-MM-DD, or null if `rec.until` is passed. */
export function nextOccurrenceIso(rec: TaskRecurrence, baseIso: string, completedIso: string, baseRolled = false): string | null {
  const step = Math.max(1, Math.floor(rec.interval || 1));
  let next: string;

  if (rec.basis === 'completion') {
    if (rec.freq === 'weekly') next = addDaysIso(completedIso, step * 7);
    else if (rec.freq === 'monthly') next = nextMonthlySchedule(completedIso, completedIso, step);
    else next = addDaysIso(completedIso, step);
  } else {
    const afterIso = baseIso >= completedIso ? baseIso : completedIso;
    if (rec.freq === 'daily') next = nextDailySchedule(baseIso, afterIso, step);
    else if (rec.freq === 'weekly') next = nextWeeklySchedule(baseIso, afterIso, step, rec.byWeekday);
    // This month's rule day counts if still ahead. A rolled base has lost the phase of a longer interval.
    else next = nextMonthlySchedule(baseIso, afterIso, step, rec.byMonthDay, baseRolled && step > 1 ? 1 : 0);
  }

  if (rec.until && next > rec.until) return null;
  return next;
}

/** A weekly or monthly rule with no stored day takes it from the current date; pin it before that date moves. */
export function pinSeriesDay(t: DayTask): DayTask {
  const rec = t.recurrence;
  const anchor = t.dueDate ?? t.scheduledDate;
  if (!rec || !anchor || rec.basis === 'completion') return t;
  if (rec.freq === 'weekly' && !rec.byWeekday?.length) return { ...t, recurrence: { ...rec, byWeekday: [weekdayOfIso(anchor)] } };
  if (rec.freq === 'monthly' && !rec.byMonthDay) return { ...t, recurrence: { ...rec, byMonthDay: Number(anchor.slice(8, 10)) } };
  return t;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeSeriesPhase(raw: unknown): SeriesPhase | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { date, movedTo } = raw as Partial<Record<keyof SeriesPhase, unknown>>;
  return typeof date === 'string' && ISO_DAY.test(date) && typeof movedTo === 'string' && ISO_DAY.test(movedTo)
    ? { date, movedTo } : undefined;
}

/** The planned day, unless the user has since moved the task elsewhere. */
export const phaseDay = (t: DayTask): string | undefined =>
  t.seriesPhase && t.seriesPhase.movedTo === t.scheduledDate ? t.seriesPhase.date : undefined;

/** Rollover is about to overwrite the date a no-deadline series counts from; keep it. */
export function keepSeriesPhase(t: DayTask, todayIso: string): DayTask {
  const date = t.recurrence && !t.dueDate ? phaseDay(t) ?? t.scheduledDate : undefined;
  return date ? { ...t, seriesPhase: { date, movedTo: todayIso } } : t;
}

/**
 * Spawn the next instance of a completed recurring task.
 * Checks ALL rows (including tombstones) so deleting the next instance prevents resurrection;
 * only a tombstone left by reopening (`createdAt: 0`) may be spawned again.
 */
export function spawnNextInstance(
  done: DayTask,
  all: readonly DayTask[],
  completedIso: string,
  now: number,
): DayTask | null {
  if (!done.recurrence) return null;
  const planned = done.dueDate ? undefined : phaseDay(done);
  const baseDate = done.dueDate ?? planned ?? done.scheduledDate ?? completedIso;
  // Rows rolled before the phase was stored only have the day they rolled to.
  const phaseLost = Boolean(done.rolledOver && !done.dueDate && !planned);
  const nextDate = nextOccurrenceIso(done.recurrence, baseDate, completedIso, phaseLost);
  if (!nextDate) return null;

  const seriesId = done.seriesId ?? done.id;
  const doneSeq = done.seq ?? 0;
  const id = nextInstanceId(done);
  const withdrawn = all.find((t) => t.id === id && t.deleted && t.createdAt === 0);
  if (all.some((t) => t !== withdrawn && (t.id === id || ((t.seriesId ?? t.id) === seriesId && (t.seq ?? 0) > doneSeq)))) return null;
  // Must be newer than the tombstone it replaces (a tie goes to the delete).
  const stamp = withdrawn ? Math.max(now, withdrawn.updatedAtMs + 1) : now;

  const rule = pinSeriesDay(done).recurrence ?? done.recurrence;

  const next: DayTask = {
    id,
    title: done.title,
    completed: false,
    listId: done.listId,
    priority: done.priority,
    subtasks: done.subtasks.map((s) => ({ id: s.id, title: s.title, done: false })),
    recurrence: {
      ...rule,
      ...(rule.byWeekday ? { byWeekday: [...rule.byWeekday] } : {}),
    },
    seriesId,
    seq: doneSeq + 1,
    scheduledDate: nextDate,
    dueDate: nextDate,
    createdAt: stamp,
    updatedAtMs: stamp,
  };
  if (done.emoji) next.emoji = done.emoji;
  if (done.durationMin && done.durationMin > 0) next.durationMin = done.durationMin;
  const { scheduledTime, prayerAnchor } = seriesTime(done);
  if (scheduledTime) next.scheduledTime = scheduledTime;
  if (prayerAnchor) next.prayerAnchor = { ...prayerAnchor };
  if (done.notes) next.notes = done.notes;
  if (done.dueTime) next.dueTime = done.dueTime;
  if (done.allowOverlap) next.allowOverlap = true;
  if (done.gridVisibility) next.gridVisibility = done.gridVisibility;
  return next;
}

/**
 * Reopening a repeating task takes back the next instance it spawned, unless the user has since
 * edited or completed it (spawned rows have `updatedAtMs === createdAt`).
 */
export function withdrawNextInstance(reopened: DayTask, all: readonly DayTask[], now: number): DayTask | null {
  const id = nextInstanceId(reopened);
  const next = all.find((t) => t.id === id);
  if (!next || next.deleted || next.completed || next.updatedAtMs !== next.createdAt) return null;
  return { ...next, deleted: true, createdAt: 0, updatedAtMs: Math.max(now, next.updatedAtMs + 1) };
}

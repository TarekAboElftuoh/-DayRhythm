import type { DayTask, TaskPriority } from '../../types/rhythm/dayTask';
import { isExpiredCompleted } from '../dashboard/dayTaskPurge';
import { addDaysIso } from '../dashboard/dayTaskRecurrence';
import { ARCHIVE_LIST } from '../rituals/ritualWindow';

/** Pure task view selectors, sorters, tab cue logic, and Arabic timestamp formatting. */

export type TaskView = 'today' | 'upcoming' | 'all' | 'done';
export type TaskSort = 'due' | 'priority' | 'created';
export type TaskTabCue =
  | { kind: 'count'; count: number }
  | { kind: 'tomorrow' }
  | { kind: 'soon' }
  | { kind: 'none' };

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };
const MIN_CREATED_MS = Date.UTC(2020, 0, 1);
const ID_TS_RE = /^t_([0-9a-z]{8})[0-9a-z]{0,4}(?:~\d+)?$/;
const AR_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
] as const;

function localIsoOfMs(ms: number): string {
  const d = new Date(ms);
  const y = String(d.getFullYear()).padStart(4, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isCompletedToday(t: DayTask, todayIso: string): boolean {
  if (!t.completed) return false;
  return t.completedAt !== undefined ? localIsoOfMs(t.completedAt) === todayIso : t.scheduledDate === todayIso;
}

/** Returns `createdAt` if positive, else decodes `t_<base36>` timestamp if after 2020-01-01, else null. */
export function createdAtMs(task: Pick<DayTask, 'id' | 'createdAt'>): number | null {
  if (Number.isFinite(task.createdAt) && task.createdAt > 0) return task.createdAt;
  const match = ID_TS_RE.exec(task.id);
  if (!match) return null;
  const ms = Number.parseInt(match[1], 36);
  return Number.isFinite(ms) && ms > MIN_CREATED_MS ? ms : null;
}

function compareDate(a: DayTask, b: DayTask): number {
  if (a.scheduledDate && b.scheduledDate) {
    return a.scheduledDate < b.scheduledDate ? -1 : a.scheduledDate > b.scheduledDate ? 1 : 0;
  }
  if (a.scheduledDate) return -1;
  if (b.scheduledDate) return 1;
  return 0;
}

function compareTime(a: DayTask, b: DayTask): number {
  if (a.scheduledTime && b.scheduledTime) {
    return a.scheduledTime < b.scheduledTime ? -1 : a.scheduledTime > b.scheduledTime ? 1 : 0;
  }
  if (a.scheduledTime) return -1;
  if (b.scheduledTime) return 1;
  return 0;
}

const comparePriority = (a: DayTask, b: DayTask): number => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];

function compareCreatedDesc(a: DayTask, b: DayTask): number {
  const am = createdAtMs(a);
  const bm = createdAtMs(b);
  if (am !== null && bm !== null) return bm - am;
  if (am !== null) return -1;
  if (bm !== null) return 1;
  return 0;
}

const compareDue = (a: DayTask, b: DayTask): number =>
  compareDate(a, b) || compareTime(a, b) || comparePriority(a, b) || compareCreatedDesc(a, b);

const compareCompletedDesc = (a: DayTask, b: DayTask): number => (b.completedAt ?? -1) - (a.completedAt ?? -1);

/** Selects and orders live tasks for a view using `scheduledDate`. Keeps held items visible during 2-beat completion. */
export function selectView(
  tasks: readonly DayTask[],
  view: TaskView,
  todayIso: string,
  now: number = Date.now(),
  held?: ReadonlySet<string>,
): DayTask[] {
  const live = tasks.filter((t) => !t.deleted);
  const isHeld = (t: DayTask) => Boolean(held?.has(t.id));
  const isSunk = (t: DayTask) => t.completed && !isHeld(t);
  if (view === 'done') {
    return live.filter((t) => t.completed && !isExpiredCompleted(t, now)).sort(compareCompletedDesc);
  }
  if (view === 'upcoming') {
    const start = addDaysIso(todayIso, 1);
    const end = addDaysIso(todayIso, 7);
    return live
      .filter((t) => (!t.completed || isHeld(t)) && Boolean(t.scheduledDate && t.scheduledDate >= start && t.scheduledDate <= end))
      .sort(compareDue);
  }
  if (view === 'all') {
    return live.filter((t) => !t.completed || isHeld(t)).sort(compareDue);
  }
  return live
    .filter((t) => Boolean(t.scheduledDate && t.scheduledDate <= todayIso && (!t.completed || isHeld(t) || isCompletedToday(t, todayIso))))
    .sort((a, b) => {
      const aSunk = isSunk(a);
      const bSunk = isSunk(b);
      if (aSunk !== bSunk) return aSunk ? 1 : -1;
      return aSunk ? compareCompletedDesc(a, b) : compareDue(a, b);
    });
}

/** Sorts a view list. No-op for `'done'`; keeps completed tasks sunk only once released from `held`. */
export function sortView(
  tasks: DayTask[],
  sort: TaskSort,
  view: TaskView,
  held?: ReadonlySet<string>,
): DayTask[] {
  if (view === 'done') return tasks;
  const isSunk = (t: DayTask) => t.completed && !held?.has(t.id);
  return [...tasks].sort((a, b) => {
    const aSunk = isSunk(a);
    const bSunk = isSunk(b);
    if (aSunk !== bSunk) return aSunk ? 1 : -1;
    if (aSunk) return compareCompletedDesc(a, b);
    if (sort === 'priority') return comparePriority(a, b) || compareDate(a, b) || compareTime(a, b) || compareCreatedDesc(a, b);
    if (sort === 'created') return compareCreatedDesc(a, b) || comparePriority(a, b) || compareDate(a, b);
    return compareDue(a, b);
  });
}

/** Stateless tab cue (first match wins): today/overdue count -> tomorrow -> +2..+7 days -> none. */
export function taskTabCue(tasks: readonly DayTask[], todayIso: string): TaskTabCue {
  const tomorrowIso = addDaysIso(todayIso, 1);
  const plus7Iso = addDaysIso(todayIso, 7);
  let todayCount = 0;
  let hasTomorrow = false;
  let hasSoon = false;
  for (const t of tasks) {
    if (t.deleted || t.completed || !t.scheduledDate || t.listId === ARCHIVE_LIST) continue;
    if (t.scheduledDate <= todayIso) todayCount += 1;
    else if (t.scheduledDate === tomorrowIso) hasTomorrow = true;
    else if (t.scheduledDate <= plus7Iso) hasSoon = true;
  }
  if (todayCount > 0) return { kind: 'count', count: todayCount };
  if (hasTomorrow) return { kind: 'tomorrow' };
  if (hasSoon) return { kind: 'soon' };
  return { kind: 'none' };
}

/** Clean Arabic 12-hour date/time string for Done view and subtask timestamps. */
export function formatStampAr(ms: number): string {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.getDate();
  const month = AR_MONTHS[d.getMonth()];
  const h24 = d.getHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const min = String(d.getMinutes()).padStart(2, '0');
  const period = h24 >= 12 ? 'م' : 'ص';
  return `${day} ${month} · ${h12}:${min} ${period}`;
}

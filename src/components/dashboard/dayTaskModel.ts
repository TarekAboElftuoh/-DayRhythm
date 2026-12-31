import type { DayTask, DayTaskDoc, Subtask, TaskPriority, TaskRecurrence, TaskRolloverMode } from '../../types/rhythm/dayTask';
import { sanitizePrayerAnchor } from '../../utils/waveOneSyncFields';
import { endTodayDefer, sanitizeDeferredFrom } from '../../engines/rhythm/deferToday';
import { DEFAULT_LISTS, normalizeListName } from '../../utils/dayTaskLists';
import { keepSeriesPhase, pinSeriesDay, sanitizeSeriesPhase } from './dayTaskRecurrence';
import { ARCHIVE_LIST } from '../rituals/ritualWindow';

export { DEFAULT_LISTS, normalizeListName };

/** Pure DayTask model: migration, serialization, stamping and list helpers. No I/O. */

const PRIORITY_ORDER: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };
const FREQS: readonly TaskRecurrence['freq'][] = ['daily', 'weekly', 'monthly'];

export const newId = (): string => `t_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const field = (raw: object, key: string): unknown => Reflect.get(raw, key);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const finite = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const positive = (v: unknown): number | undefined => { const n = finite(v); return n !== undefined && n > 0 ? n : undefined; };
const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null;

function migrateSubtasks(v: unknown): Subtask[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isObject).map((s) => {
    const done = field(s, 'done') === true;
    const completedAt = done ? finite(field(s, 'completedAt')) : undefined;
    return { id: String(field(s, 'id') ?? ''), title: String(field(s, 'title') ?? ''), done, ...(completedAt !== undefined ? { completedAt } : {}) };
  });
}

function migrateRecurrence(v: unknown): TaskRecurrence | undefined {
  if (!isObject(v)) return undefined;
  const freq = FREQS.find((f) => f === field(v, 'freq'));
  if (!freq) return undefined;
  const interval = positive(field(v, 'interval'));
  const out: TaskRecurrence = { freq, interval: interval ? Math.round(interval) : 1 };
  const days = field(v, 'byWeekday');
  if (Array.isArray(days)) {
    const clean = days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6);
    if (clean.length) out.byWeekday = clean;
  }
  const monthDay = finite(field(v, 'byMonthDay'));
  if (monthDay !== undefined && Number.isInteger(monthDay) && monthDay >= 1 && monthDay <= 31) out.byMonthDay = monthDay;
  const basis = field(v, 'basis');
  if (basis === 'schedule' || basis === 'completion') out.basis = basis;
  const until = str(field(v, 'until'));
  if (until) out.until = until;
  return out;
}

/**
 * Lazy, pure, idempotent read migration for localStorage / Firestore / Spirc / backup rows.
 * `updatedAtMs` falls back to `createdAt` (never Date.now()) so every device agrees.
 * Only rows without `updatedAtMs` (written before the schedule/deadline split) fall back from
 * `scheduled*` to `due*`; on any later row an absent schedule means the user cleared it.
 */
export function migrateDayTask(raw: object, fallbackId: string): DayTask {
  const p = field(raw, 'priority');
  const listId = str(field(raw, 'listId'));
  const createdAt = finite(field(raw, 'createdAt')) ?? 0;
  const completed = field(raw, 'completed') === true;
  const t: DayTask = {
    id: String(field(raw, 'id') ?? fallbackId),
    title: String(field(raw, 'title') ?? ''),
    completed,
    listId: listId ?? DEFAULT_LISTS[0],
    priority: p === 'high' || p === 'low' ? p : 'medium',
    subtasks: migrateSubtasks(field(raw, 'subtasks')),
    createdAt,
    updatedAtMs: finite(field(raw, 'updatedAtMs')) ?? createdAt,
  };
  const dueDate = str(field(raw, 'dueDate'));
  const dueTime = str(field(raw, 'dueTime'));
  const legacy = finite(field(raw, 'updatedAtMs')) === undefined;
  const scheduledDate = str(field(raw, 'scheduledDate')) ?? (legacy ? dueDate : undefined);
  const scheduledTime = str(field(raw, 'scheduledTime')) ?? (legacy ? dueTime : undefined);
  const notes = str(field(raw, 'notes'));
  const durationMin = positive(field(raw, 'durationMin'));
  const recurrence = migrateRecurrence(field(raw, 'recurrence'));
  const seriesId = str(field(raw, 'seriesId'));
  const seq = finite(field(raw, 'seq'));
  const actualDurationMin = positive(field(raw, 'actualDurationMin'));
  const completedAt = completed ? finite(field(raw, 'completedAt')) : undefined;
  const emoji = str(field(raw, 'emoji'));
  if (dueDate) t.dueDate = dueDate;
  if (dueTime) t.dueTime = dueTime;
  if (notes) t.notes = notes.slice(0, 2000);
  if (scheduledDate) t.scheduledDate = scheduledDate;
  if (scheduledTime) t.scheduledTime = scheduledTime;
  const prayerAnchor = sanitizePrayerAnchor(field(raw, 'prayerAnchor'));
  if (prayerAnchor !== undefined) t.prayerAnchor = prayerAnchor;
  if (durationMin) t.durationMin = durationMin;
  if (field(raw, 'allowOverlap') === true) t.allowOverlap = true;
  if (recurrence) t.recurrence = recurrence;
  const deferredFrom = recurrence && sanitizeDeferredFrom(field(raw, 'deferredFrom'));
  if (deferredFrom) t.deferredFrom = deferredFrom;
  const seriesPhase = recurrence && sanitizeSeriesPhase(field(raw, 'seriesPhase'));
  if (seriesPhase) t.seriesPhase = seriesPhase;
  if (seriesId) t.seriesId = seriesId;
  if (seq !== undefined && Number.isInteger(seq) && seq >= 0) t.seq = seq;
  if (actualDurationMin) t.actualDurationMin = actualDurationMin;
  if (completedAt !== undefined) t.completedAt = completedAt;
  const gv = field(raw, 'gridVisibility');
  if (gv === 'system' || gv === 'hidden') t.gridVisibility = gv;
  if (field(raw, 'rolledOver') === true) t.rolledOver = true;
  if (emoji) t.emoji = emoji;
  if (field(raw, 'deleted') === true) t.deleted = true;
  return t;
}

export const normalize = migrateDayTask;

/** Firestore doc: whitelists every canonical field, omits undefined values and the tombstone flag. */
export function toDoc(t: DayTask): DayTaskDoc {
  const out: DayTaskDoc = {
    id: t.id, title: t.title, completed: t.completed, listId: t.listId, priority: t.priority,
    subtasks: t.subtasks.map((s) => ({
      id: s.id, title: s.title, done: s.done, ...(s.done && s.completedAt !== undefined ? { completedAt: s.completedAt } : {}),
    })),
    createdAt: t.createdAt, updatedAtMs: t.updatedAtMs,
  };
  if (t.dueDate) out.dueDate = t.dueDate;
  if (t.dueTime) out.dueTime = t.dueTime;
  if (t.notes) out.notes = t.notes;
  if (t.scheduledDate) out.scheduledDate = t.scheduledDate;
  if (t.scheduledTime) out.scheduledTime = t.scheduledTime;
  if (t.prayerAnchor !== undefined) out.prayerAnchor = t.prayerAnchor;
  if (t.durationMin && t.durationMin > 0) out.durationMin = t.durationMin;
  if (t.allowOverlap) out.allowOverlap = true;
  if (t.recurrence) out.recurrence = { ...t.recurrence };
  if (t.recurrence && t.deferredFrom) out.deferredFrom = { ...t.deferredFrom };
  if (t.recurrence && t.seriesPhase) out.seriesPhase = { ...t.seriesPhase };
  if (t.seriesId) out.seriesId = t.seriesId;
  if (t.seq !== undefined) out.seq = t.seq;
  if (t.actualDurationMin && t.actualDurationMin > 0) out.actualDurationMin = t.actualDurationMin;
  if (t.completed && t.completedAt !== undefined) out.completedAt = t.completedAt;
  if (t.rolledOver) out.rolledOver = true;
  if (t.gridVisibility === 'system' || t.gridVisibility === 'hidden') out.gridVisibility = t.gridVisibility;
  if (t.emoji) out.emoji = t.emoji;
  return out;
}

export const clean = toDoc;

/** Spirc / backup row: the Firestore doc plus `deleted: true` for tombstones. */
export const toSpircPayload = (t: DayTask): DayTaskDoc => (t.deleted ? { ...toDoc(t), deleted: true } : toDoc(t));

/** Write-path stamp: monotonic LWW clock and completedAt on toggle. */
export function stampTask(prev: DayTask | undefined, next: DayTask, now: number): DayTask {
  const out: DayTask = { ...next, updatedAtMs: Math.max(now, (prev?.updatedAtMs ?? 0) + 1) };
  if (!next.completed) delete out.completedAt;
  else if (prev && !prev.completed) out.completedAt = now;
  else out.completedAt = next.completedAt ?? prev?.completedAt ?? now;
  return out;
}

/** Live tasks only: tombstones stay in state/storage but never reach UI or counts. */
export const visibleTasks = (all: readonly DayTask[]): DayTask[] => all.filter((t) => !t.deleted);

/** Every user reschedule goes through this, so a rolled-over task becomes active again. */
export const schedulePatch = (date?: string, time?: string): Pick<DayTask, 'scheduledDate' | 'scheduledTime' | 'rolledOver'> =>
  ({ scheduledDate: date || undefined, scheduledTime: time || undefined, rolledOver: undefined });

/** Incomplete live tasks scheduled before today, moved to today (caller stamps + persists). `dueDate` stays. */
export const rolloverScheduled = (all: readonly DayTask[], todayIso: string, mode: TaskRolloverMode = 'tray'): DayTask[] =>
  all.filter((t) => !t.deleted && !t.completed && t.scheduledDate && t.scheduledDate < todayIso)
    .map((t) => ({ ...endTodayDefer(keepSeriesPhase(pinSeriesDay(t), todayIso)), scheduledDate: todayIso, rolledOver: true, ...(mode === 'unschedule' && { scheduledTime: undefined }) }));

/**
 * Day rollover is derived, not a user edit: `updatedAtMs` stays and nothing is written to the cloud, so a
 * stale copy can never beat a completion made on another device. Same array when nothing moves.
 */
export function applyRollover(all: DayTask[], todayIso: string, mode?: TaskRolloverMode): DayTask[] {
  const moved = rolloverScheduled(all, todayIso, mode);
  return moved.length ? moved.reduce((list, t) => insertTask(list, t), all) : all;
}

export function sortTasks(list: DayTask[]): DayTask[] {
  return [...list].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const pr = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (pr) return pr;
    return b.createdAt - a.createdAt;
  });
}

/** Insert-or-replace by id. Re-inserting a deleted task is the Undo restore. */
export const insertTask = (prev: DayTask[], t: DayTask): DayTask[] =>
  prev.some((x) => x.id === t.id) ? prev.map((x) => (x.id === t.id ? t : x)) : [t, ...prev];

/** Open (not completed, deleted or archived) DayTasks — the single source for the tab badge and header count. */
export const countOpenTasks = (list: DayTask[]): number => list.filter((t) => !t.completed && !t.deleted && t.listId !== ARCHIVE_LIST).length;

/** Rename a custom list. Default/duplicate/empty targets are rejected (returns null). */
export function applyRenameList(
  customLists: string[], tasks: DayTask[], from: string, to: string
): { customLists: string[]; tasks: DayTask[] } | null {
  const n = normalizeListName(to);
  if (!n || n === from || DEFAULT_LISTS.includes(from) || DEFAULT_LISTS.includes(n) || customLists.includes(n)) return null;
  return {
    customLists: customLists.map((l) => (l === from ? n : l)),
    tasks: tasks.map((t) => (t.listId === from ? { ...t, listId: n } : t)),
  };
}

/** Remove a custom list; its tasks fall back safely to the first default list (`عام`). */
export function applyRemoveList(
  customLists: string[], tasks: DayTask[], name: string
): { customLists: string[]; tasks: DayTask[] } | null {
  if (DEFAULT_LISTS.includes(name)) return null;
  return {
    customLists: customLists.filter((l) => l !== name),
    tasks: tasks.map((t) => (t.listId === name ? { ...t, listId: DEFAULT_LISTS[0] } : t)),
  };
}

/** Atomic batch patch for cascade replan & single-step undo: stamps every changed live task once. */
export function applyTaskPatchesBatch(
  all: readonly DayTask[],
  entries: ReadonlyArray<{ readonly id: string; readonly changes: Partial<DayTask> }>,
  now: number,
): { nextAll: DayTask[]; changed: DayTask[] } {
  if (entries.length === 0) return { nextAll: [...all], changed: [] };
  const byId = new Map(entries.map((e) => [e.id, e.changes] as const));
  const changed: DayTask[] = [];
  const nextAll = all.map((cur) => {
    if (cur.deleted) return cur;
    const ch = byId.get(cur.id);
    if (!ch) return cur;
    const stamped = stampTask(cur, { ...cur, ...ch }, now);
    changed.push(stamped);
    return stamped;
  });
  return { nextAll, changed };
}

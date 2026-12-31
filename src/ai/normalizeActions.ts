/**
 * Model output is untrusted: repair what is unambiguous, drop only the item that cannot be trusted.
 * Runs on every proposal list before the schedule guard and the executors see it.
 */
import { hasPrayerMutation } from './actions/day';
import { isRecord } from './actions/common';

export type ActionKind = 'calendar' | 'task' | 'habit' | 'creative' | 'medication' | 'memory';

type Item = Record<string, unknown>;

const TIME_FIELDS: Record<ActionKind, string[]> = {
  calendar: ['startTime24'], task: ['scheduledTime'], habit: ['fixedTime24'],
  creative: ['scheduledTime24'], medication: ['time24'], memory: [],
};
const DATE_FIELDS: Record<ActionKind, string[]> = {
  calendar: ['dateIso'], task: ['scheduledDate', 'dueDateIso'], habit: [], creative: ['expiresOnDate'],
  medication: ['courseEndDate'], memory: [],
};
/** Operations that only point at an existing item: a bad time on them is noise, not a reason to refuse. */
const TIMELESS = new Set(['delete', 'remove', 'complete', 'reopen', 'pause', 'toggle_today', 'log_session', 'mark_taken']);
const ID_FIELD: Partial<Record<ActionKind, string>> = {
  calendar: 'eventId', task: 'taskId', habit: 'habitId', creative: 'activityId', medication: 'medicationId',
};
/** Set by the app itself (undo, offline queue), never by the model. */
const APP_ONLY = ['restore', 'clientEventId'];

/** "9:00", "٩:٣٠", "3:10 م" → "HH:MM", on the 5-minute grid (up to 23:55) unless `snap` is off; else null. */
export function normalizeClock(raw: unknown, snap = true): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15)).trim().toLowerCase();
  const match = /^(\d{1,2}):(\d{2})(?::00)?\s*(ص|م|am|pm)?$/.exec(text);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const marker = match[3];
  if (minute > 59 || hour > 23 || (marker && (hour < 1 || hour > 12))) return null;
  if (marker) hour = (hour % 12) + (marker === 'م' || marker === 'pm' ? 12 : 0);
  const exact = hour * 60 + minute;
  const total = snap ? Math.min(23 * 60 + 55, Math.round(exact / 5) * 5) : exact;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/** null = the item asks for something that cannot be done as written. */
function repair(kind: ActionKind, raw: unknown): Item | null {
  if (!isRecord(raw) || hasPrayerMutation(raw)) return null;
  const item: Item = { ...raw };
  APP_ONLY.forEach((key) => delete item[key]);
  if (['title', 'name'].some((key) => item[key] !== undefined && typeof item[key] !== 'string')) return null;
  const operation = String(item.operation);
  const idField = ID_FIELD[kind];
  // A new item has no id yet; an invented one could collide with a saved item.
  if (idField && (operation === 'create' || operation === 'add')) delete item[idField];
  const timeless = TIMELESS.has(operation);
  // A dose log is keyed by the stored time, so mark_taken keeps it exactly as sent.
  if (kind === 'medication' && operation === 'mark_taken') return item;
  // Not snapped: a calendar event may start the minute a prayer window ends (15:13), and a medication
  // update must keep the stored dose time that today's log and the anchors are keyed by.
  const snap = kind !== 'calendar' && !(kind === 'medication' && operation === 'update');
  for (const key of [...TIME_FIELDS[kind], ...DATE_FIELDS[kind]]) {
    if (item[key] === undefined) continue;
    const isTime = TIME_FIELDS[kind].includes(key);
    const value = isTime ? normalizeClock(item[key], snap) : isDate(item[key]) ? item[key] : null;
    if (value !== null) item[key] = value;
    // '' is how a hobby's time or expiry is cleared.
    else if (item[key] === '' && kind === 'creative') continue;
    else if (item[key] === '' || item[key] === null || timeless) delete item[key];
    // The medication executor names the medicine whose time it could not read, so it gets the raw value.
    else if (kind !== 'medication' || !isTime) return null;
  }
  // A new time without its day moves nothing on one write path and jumps to today on another.
  if (kind === 'calendar' && (operation === 'update' || operation === 'shift')
    && item.startTime24 && !item.dateIso && typeof item.startInMinutes !== 'number') return null;
  return kind === 'medication' ? repairDoseTimes(item, snap) : item;
}

function repairDoseTimes(item: Item, snap: boolean): Item {
  const clock = (time: unknown) => normalizeClock(time, snap);
  if (Array.isArray(item.times24)) {
    item.times24 = [...new Set(item.times24.map((time: unknown) => clock(time) ?? time))];
  }
  // Anchor keys must move with the dose times they belong to.
  if (Array.isArray(item.doseAnchors)) {
    item.doseAnchors = item.doseAnchors.map((anchor: unknown) => (isRecord(anchor)
      ? { ...anchor, time24: clock(anchor.time24) ?? anchor.time24 } : anchor));
  } else if (isRecord(item.doseAnchors)) {
    item.doseAnchors = Object.fromEntries(Object.entries(item.doseAnchors)
      .map(([time, anchor]) => [clock(time) ?? time, anchor]));
  }
  return item;
}

const stableKey = (value: unknown): string => JSON.stringify(value, (_key, child) => (isRecord(child)
  ? Object.fromEntries(Object.entries(child).sort(([a], [b]) => a.localeCompare(b))) : child));

/** Two sessions of one hobby can be real; every other exact repeat is the model saying it twice. */
const repeatable = (item: Item) => item.operation === 'log_session';

export function normalizeActions(kind: ActionKind, raw: readonly unknown[]): { items: Item[]; dropped: number } {
  const repaired = raw.map((entry) => repair(kind, entry));
  const valid = repaired.filter((item): item is Item => item !== null);
  const idField = ID_FIELD[kind];
  const removed = new Set<unknown>(valid.flatMap((item) => (idField && item[idField]
    && (item.operation === 'delete' || item.operation === 'remove') ? [item[idField]] : [])));
  const seen = new Set<string>();
  const items = valid.filter((item) => {
    // Editing what the same reply deletes would fail the whole batch at execution.
    if (idField && removed.has(item[idField]) && item.operation !== 'delete' && item.operation !== 'remove') return false;
    if (repeatable(item)) return true;
    const key = stableKey(item);
    return !seen.has(key) && Boolean(seen.add(key));
  });
  return { items, dropped: repaired.length - valid.length };
}

/** Shown on the confirmation card, so it never silently does less than the reply says. */
export const droppedNoteAr = (count: number): string => `(استُبعد ${count} بند غير صالح — راجع الوقت والتاريخ)`;

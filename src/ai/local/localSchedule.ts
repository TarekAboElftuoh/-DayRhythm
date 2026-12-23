/** Exact dates and times for appointments and tasks, from the user's words plus the live item being edited. */
import { formatMinutes24h, getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { addDaysIso } from '../../engines/hydration/hydrationDays';
import { normalizePhrase } from '../egyptian/normalize';
import type { FixedItem, ItemRequest } from './localArgs';
import { listInText, onlySaid, recurrenceOf, validOnly, type Item } from './localDetails';
import { dayOn, type LiveItem } from './liveState';
import { nextDateFor, nextWeekday } from './localWhen';

const LATER = /(?:^| )(?:و|ف)?(?:ا|ت)?(?:اجل|اجله|اجلها|اخر|اخره|اخرها|زحلق|زحلقه|رحل|رحله|رحلها)(?:لي)?(?= |$)/u;
const EARLIER = /(?:^| )(?:و|ف)?(?:ا|ت)?(?:قدم|قدمه|قدمها|بدر|بدري)(?:لي)?(?= |$)/u;
const SERIES = /(?:^| )(?:كل المرات|كل الايام|السلسله|كلها|كلهم|دايما|علي طول)(?= |$)/u;
const DEFAULT_MINUTES = 30;
const WEEKDAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function shifted(dateIso: string, time24: string, minutes: number): { dateIso: string; time24: string } {
  const [h, m] = time24.split(':').map(Number);
  const total = h * 60 + m + minutes;
  return { dateIso: addDaysIso(dateIso, Math.floor(total / 1440)), time24: formatMinutes24h(((total % 1440) + 1440) % 1440) };
}

/** Signed minutes for "أجّل ساعة" / "قدّم نص ساعة"; a named hour means a new time, not a shift. */
function shiftIn(r: ItemRequest): number | undefined {
  if (r.when.time24 || !r.when.spanMin) return undefined;
  const clean = normalizePhrase(r.text);
  return LATER.test(clean) ? r.when.spanMin : EARLIER.test(clean) ? -r.when.spanMin : undefined;
}

/** Appointments need a clock time, so "بعد العصر" becomes one from that day's real prayer times (read only). */
function anchorTime(r: ItemRequest, dateIso: string): string | undefined {
  const { anchor } = r.when;
  if (!anchor) return undefined;
  const prayers = dayOn(r.state, r.nowMs, dateIso)?.prayers as Record<string, string> | null | undefined;
  const base = prayers?.[anchor.prayer === 'jumuah' ? 'dhuhr' : anchor.prayer];
  if (!base) return undefined;
  const offset = anchor.offsetMinutes ?? (anchor.relation === 'at' ? 0 : 30);
  return shifted(dateIso, base, anchor.relation === 'before' ? -offset : offset).time24;
}

function currentSlot(r: ItemRequest, target: LiveItem) {
  const event = r.state.events.find(({ id }) => id === target.id);
  if (!event) return undefined;
  if (event.start.length <= 10) return { calendarId: event.calendarId, dateIso: event.start };
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/.test(event.start);
  const start = new Date(event.start);
  const minutes = event.end ? Math.round((Date.parse(event.end) - start.valueOf()) / 60_000) : NaN;
  return {
    calendarId: event.calendarId,
    dateIso: zoned ? getDateIsoInTimeZone(r.state.timeZone, start) : event.start.slice(0, 10),
    time24: zoned ? formatMinutes24h(getNowMinutesInTimeZone(r.state.timeZone, start)) : event.start.slice(11, 16),
    minutes: Number.isFinite(minutes) && minutes >= 0 ? minutes : undefined,
  };
}

export function calendarItem(raw: Item, r: ItemRequest, target?: LiveItem): FixedItem {
  const item = onlySaid(validOnly(raw, ['dateIso'], ['startTime24']), r.text);
  const { when } = r;
  delete item.startInMinutes;
  delete item.applyToAllDays;
  if (!when.hintsDate) delete item.dateIso;
  if (!when.hintsTime) delete item.startTime24;
  if (r.single && when.dateIso) item.dateIso = when.dateIso;
  if (r.single && when.time24) item.startTime24 = when.time24;
  const slot = target && currentSlot(r, target);
  if (slot?.calendarId) item.calendarId = slot.calendarId;
  if (SERIES.test(normalizePhrase(r.text)) && target) item.applyToAllDays = true;
  if (item.operation === 'delete') {
    return { operation: 'delete', title: item.title, eventId: item.eventId,
      ...(item.calendarId ? { calendarId: item.calendarId } : {}), ...(target?.dateIso ? { dateIso: target.dateIso } : {}),
      ...(slot?.time24 ? { startTime24: slot.time24 } : {}), ...(item.applyToAllDays ? { applyToAllDays: true } : {}) };
  }
  if (item.operation === 'update') {
    const by = shiftIn(r);
    const anchored = r.single ? anchorTime(r, String(item.dateIso ?? slot?.dateIso ?? when.todayIso)) : undefined;
    if (by && slot?.time24) {
      const next = shifted(slot.dateIso, slot.time24, by);
      item.dateIso = next.dateIso;
      item.startTime24 = next.time24;
    } else if (anchored) item.startTime24 = anchored;
    // The write needs day, hour and length together; what the user did not change stays as it is.
    item.dateIso ??= slot?.dateIso;
    item.startTime24 ??= slot?.time24;
    if (!item.startTime24) return { ask: 'محتاج أعرف الساعة كام؟' };
    item.durationMinutes = (by === undefined ? when.spanMin : undefined) ?? slot?.minutes ?? DEFAULT_MINUTES;
    delete item.recurrenceRule;
    delete item.byDays;
    return item;
  }
  if (r.single) item.startTime24 = anchorTime(r, String(item.dateIso ?? when.todayIso)) ?? item.startTime24;
  if (!item.startTime24) return { ask: 'محتاج أعرف الميعاد الساعة كام؟' };
  item.dateIso ??= nextDateFor(String(item.startTime24), r.state, r.nowMs);
  item.durationMinutes = when.spanMin ?? DEFAULT_MINUTES;
  delete item.recurrenceRule;
  delete item.byDays;
  if (typeof when.recurrence === 'string') item.recurrenceRule = when.recurrence === 'daily' ? 'DAILY' : 'WEEKLY';
  else if (when.recurrence) {
    Object.assign(item, { recurrenceRule: 'WEEKLY', byDays: [WEEKDAY_CODES[when.recurrence.weekday]] });
    if (!when.dateIso) item.dateIso = nextWeekday(when.todayIso, when.recurrence.weekday);
  }
  return item;
}

export function taskItem(raw: Item, r: ItemRequest, lists: readonly string[]): FixedItem {
  if (raw.operation === 'complete' || raw.operation === 'reopen' || raw.operation === 'delete') {
    return { operation: raw.operation, title: raw.title, taskId: raw.taskId };
  }
  const { when } = r;
  const isNew = raw.operation === 'create';
  const item = onlySaid(validOnly(raw, ['scheduledDate', 'dueDateIso'], ['scheduledTime']), r.text);
  if (!when.hintsDate) { delete item.scheduledDate; delete item.dueDateIso; }
  if (!when.hintsTime) delete item.scheduledTime;
  if (!when.anchor) delete item.prayerAnchor;
  if (!when.recurrence) delete item.recurrence;
  if (isNew || !/(?:^| )(?:شيل|امسح|الغي|لغي|من غير|بدون)(?= |$)/u.test(normalizePhrase(r.text))) delete item.clear;
  const stored = isNew ? undefined : r.state.tasks.find(({ id }) => id === raw.taskId);
  const by = shiftIn(r);
  if (r.single) {
    if (when.dateIso) item.scheduledDate = when.dateIso;
    if (when.time24) item.scheduledTime = when.time24;
    if (by && stored?.scheduledTime) {
      const next = shifted(stored.scheduledDate ?? when.todayIso, stored.scheduledTime, by);
      item.scheduledDate = next.dateIso;
      item.scheduledTime = next.time24;
    }
    const { anchor } = when;
    if (anchor && anchor.prayer !== 'sunrise' && anchor.prayer !== 'jumuah') {
      item.prayerAnchor = { ref: anchor.prayer, edge: anchor.relation === 'before' ? 'before' : 'after', offsetMin: anchor.offsetMinutes ?? 0 };
      delete item.scheduledTime;
    } else if (anchor) {
      item.scheduledTime = anchorTime(r, String(item.scheduledDate ?? when.todayIso));
      delete item.prayerAnchor;
    }
    const recurrence = recurrenceOf(when);
    if (recurrence) {
      item.recurrence = recurrence;
      if (isNew && !item.scheduledDate) {
        item.scheduledDate = recurrence.byWeekday ? nextWeekday(when.todayIso, recurrence.byWeekday[0]) : when.todayIso;
      }
    }
  }
  if (by === undefined && when.spanMin) item.durationMin = when.spanMin;
  else delete item.durationMin;
  item.scheduledDate ??= item.dueDateIso;
  if (isNew) {
    if (item.scheduledTime && !item.scheduledDate) item.scheduledDate = nextDateFor(String(item.scheduledTime), r.state, r.nowMs);
    else if (item.prayerAnchor && !item.scheduledDate) item.scheduledDate = when.todayIso;
    if (item.scheduledDate) item.dueDateIso = item.scheduledDate;
  } else if (!stored?.dueDate && item.scheduledDate) item.dueDateIso = item.scheduledDate;
  else delete item.dueDateIso;
  delete item.taskListId;
  const list = listInText(r.text, lists);
  if (list && isNew) item.taskListId = list.name;
  if (list && !isNew && !changesOf(item).length) {
    return { say: 'نقل المهمة من قائمة لقائمة بيتعمل من شاشة المهام نفسها، مش من الشات.' };
  }
  if (!isNew && !changesOf(item).length && item.title === stored?.title) return { ask: 'محتاج أعرف أعدّل فيها إيه بالظبط؟' };
  return Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined));
}

/** Everything an update writes besides the name. */
const changesOf = (item: Item): string[] => Object.keys(item)
  .filter((key) => !['operation', 'title', 'taskId', 'taskListId'].includes(key) && item[key] !== undefined);

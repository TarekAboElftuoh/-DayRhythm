import type { PrayerTimeItem } from '../../types/dayrhythm';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { DATE, RECURRENCE, recurrenceFor, resolveEgyptianDate } from './dates';
import { normalizeEgyptian } from './normalize';
import { PRAYER, prayerAnchorFor, type PrayerAnchor } from './prayerRefs';
import { CLOCK, DURATION, RELATIVE_TIME, clockTime, spanMinutes } from './times';

export interface EgyptianParseContext {
  nowMs: number;
  timeZone: string;
  prayers?: ReadonlyArray<Pick<PrayerTimeItem, 'id' | 'adhanMinutes'>>;
  waking?: { start: number; end: number };
}

export interface EgyptianParse {
  dateIso?: string;
  time24?: string;
  prayerAnchor?: PrayerAnchor;
  durationMin?: number;
  startInMinutes?: number;
  recurrence?: ReturnType<typeof recurrenceFor>;
  rest: string;
  ambiguous: Array<'date' | 'time' | 'conflict' | 'duration'>;
}

export function parseEgyptian(text: string, context: EgyptianParseContext): EgyptianParse {
  const now = new Date(context.nowMs);
  const today = getDateIsoInTimeZone(context.timeZone, now);
  const result: EgyptianParse = { rest: normalizeEgyptian(text), ambiguous: [] };
  const take = (pattern: RegExp) => {
    const match = pattern.exec(result.rest);
    if (match) result.rest = result.rest.replace(pattern, ' ').replace(/\s+/g, ' ').trim();
    return match?.groups;
  };
  const prayer = take(PRAYER);
  if (prayer) result.prayerAnchor = prayerAnchorFor(prayer);
  const repeat = take(RECURRENCE);
  if (repeat) result.recurrence = recurrenceFor(repeat.recurrence);
  const span = take(RELATIVE_TIME);
  if (span) result.startInMinutes = spanMinutes(span);
  const duration = take(DURATION);
  if (duration) result.durationMin = spanMinutes(duration);
  const date = take(DATE);
  if (date) {
    const dawn = context.prayers?.find(({ id }) => id === 'fajr')?.adhanMinutes ?? 360;
    const beforeDawn = getNowMinutesInTimeZone(context.timeZone, now) < dawn;
    if (!beforeDawn || !/^(بكره|بكرا|غدا?)$/.test(date.date)) result.dateIso = resolveEgyptianDate(date.date, today);
    if (!result.dateIso) result.ambiguous.push('date');
  }
  const clock = take(CLOCK);
  if (clock) {
    result.time24 = clockTime(clock, context.waking ?? { start: 360, end: 1380 });
    if (!result.time24) result.ambiguous.push('time');
  }
  if ([prayer, clock, span].filter(Boolean).length > 1 || PRAYER.test(result.rest) ||
      DATE.test(result.rest) || CLOCK.test(result.rest)) result.ambiguous.push('conflict');
  if ([result.durationMin, result.startInMinutes, result.prayerAnchor?.offsetMinutes].some(
    (n) => n !== undefined && (!Number.isSafeInteger(n) || n < 0 || (duration && result.durationMin === 0)),
  )) result.ambiguous.push('duration');
  result.rest = result.rest.replace(/^[\s،,.!?؟]+|[\s،,.!?؟]+$/g, '');
  return result;
}

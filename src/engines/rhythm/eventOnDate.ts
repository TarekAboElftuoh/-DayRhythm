import type { GoogleCalendarEventItem, ScheduleBlock } from '../../types/dayrhythm';
import { parseIsoToTimeZoneInfo } from '../prayerEngine';

type Timed = Pick<GoogleCalendarEventItem, 'start'> & Partial<Pick<GoogleCalendarEventItem, 'end' | 'isAllDay'>>;

const DAY_MS = 1440 * 60_000;

/** A timed event of 24 hours or more: shown as all-day on each day it covers, and holds no slot (owner's choice). */
export const isDayLongEvent = (ev: Timed): boolean =>
  !ev.isAllDay && Boolean(ev.start?.includes('T')) && Date.parse(ev.end ?? '') - Date.parse(ev.start) >= DAY_MS;

export const isAllDayLike = (ev: Timed): boolean => Boolean(ev.isAllDay) || !ev.start?.includes('T') || isDayLongEvent(ev);

/** Last day it covers. One that ends at 00:00 does not cover that day. */
export const lastDateOf = (ev: Timed, timeZone: string): string =>
  parseIsoToTimeZoneInfo(new Date(Date.parse(ev.end ?? ev.start) - 1).toISOString(), timeZone).dateIso;

/** The event starts on `iso` in this zone, or covers it all day. */
export function isEventOnDate(ev: GoogleCalendarEventItem, iso: string, timeZone: string): boolean {
  if (!ev.start) return false;
  const start = parseIsoToTimeZoneInfo(ev.start, timeZone);
  if (isDayLongEvent(ev)) return iso >= start.dateIso && iso <= lastDateOf(ev, timeZone);
  if (!start.isAllDay && !ev.isAllDay) return start.dateIso === iso;
  const endIso = ev.end ? parseIsoToTimeZoneInfo(ev.end, timeZone).dateIso : '';
  // Google's all-day end date is the day after.
  return endIso > start.dateIso ? iso >= start.dateIso && iso < endIso : start.dateIso === iso;
}

/** Length drawn for an event with no length of its own. */
export const DRAWN_EVENT_MIN = 30;

/** Minutes to write back when an event moves: its real length, unless the user changed the drawn one. */
export function savedEventMinutes(block: Pick<ScheduleBlock, 'durationMin' | 'startIso' | 'endIso'>, shownMin: number): number {
  if (block.durationMin > 0 || shownMin !== DRAWN_EVENT_MIN) return shownMin;
  const real = Math.round((Date.parse(block.endIso ?? '') - Date.parse(block.startIso ?? '')) / 60_000);
  return real >= 0 ? real : shownMin;
}

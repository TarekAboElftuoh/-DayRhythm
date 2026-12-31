import type { GoogleCalendarEventItem, ScheduleBlock } from '../../types/dayrhythm';
import { parseIsoToTimeZoneInfo } from '../prayerEngine';

/** The event starts on `iso` in this zone, or is an all-day event that covers it. */
export function isEventOnDate(ev: GoogleCalendarEventItem, iso: string, timeZone: string): boolean {
  if (!ev.start) return false;
  const start = parseIsoToTimeZoneInfo(ev.start, timeZone);
  if (!start.isAllDay && !ev.isAllDay) return start.dateIso === iso;
  const endIso = ev.end ? parseIsoToTimeZoneInfo(ev.end, timeZone).dateIso : '';
  // Google's all-day end date is the day after.
  return endIso > start.dateIso ? iso >= start.dateIso && iso < endIso : start.dateIso === iso;
}

/** Length drawn for an event whose own length cannot fit the grid: none at all, or a day and more. */
export const DRAWN_EVENT_MIN = 30;

/** A timed event of a day or more: the grid draws it short, so its block does not hold its real time. */
export const isDayLong = (block: Pick<ScheduleBlock, 'startIso' | 'endIso'>): boolean =>
  Date.parse(block.endIso ?? '') - Date.parse(block.startIso ?? '') >= 1440 * 60_000;

/** Minutes to write back when an event moves: its real length, unless the user changed the drawn one. */
export function savedEventMinutes(block: Pick<ScheduleBlock, 'durationMin' | 'startIso' | 'endIso'>, shownMin: number): number {
  if (block.durationMin > 0 || shownMin !== DRAWN_EVENT_MIN) return shownMin;
  const real = Math.round((Date.parse(block.endIso ?? '') - Date.parse(block.startIso ?? '')) / 60_000);
  return real >= 0 ? real : shownMin;
}

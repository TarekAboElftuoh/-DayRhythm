import type { GoogleCalendarEventItem } from '../../types/dayrhythm';
import { parseIsoToTimeZoneInfo } from '../prayerEngine';
import type { MinuteBlock } from './hardBlockShift';

export type TimedEvent = Pick<GoogleCalendarEventItem, 'start'> &
  Partial<Pick<GoogleCalendarEventItem, 'end' | 'isAllDay' | 'status'>>;

/** Timed calendar events of one day as inclusive minute blocks for sunlight placement. */
export function calendarHardBlocks(events: TimedEvent[], dateIso: string, timeZone: string): MinuteBlock[] {
  const out: MinuteBlock[] = [];
  for (const ev of events) {
    if (ev.isAllDay || ev.status === 'cancelled' || !ev.start || !ev.end) continue;
    const s = parseIsoToTimeZoneInfo(ev.start, timeZone);
    if (s.isAllDay || s.dateIso !== dateIso) continue;
    const e = parseIsoToTimeZoneInfo(ev.end, timeZone);
    const endMin = e.dateIso === s.dateIso ? e.minutesSinceMidnight : 1440;
    if (endMin - s.minutesSinceMidnight <= 1) continue;
    out.push([s.minutesSinceMidnight, endMin - 1]);
  }
  return out;
}

import type { GoogleCalendarEventItem } from '../../types/dayrhythm';
import { parseIsoToTimeZoneInfo } from '../prayerEngine';
import { isAllDayLike } from '../rhythm/eventOnDate';
import type { MinuteBlock } from './hardBlockShift';

export type TimedEvent = Pick<GoogleCalendarEventItem, 'start'> &
  Partial<Pick<GoogleCalendarEventItem, 'end' | 'isAllDay' | 'status'>>;

/** Timed calendar events of one day as inclusive minute blocks for sunlight placement. */
export function calendarHardBlocks(events: TimedEvent[], dateIso: string, timeZone: string): MinuteBlock[] {
  const out: MinuteBlock[] = [];
  for (const ev of events) {
    if (ev.status === 'cancelled' || !ev.start || !ev.end || isAllDayLike(ev)) continue;
    const s = parseIsoToTimeZoneInfo(ev.start, timeZone);
    if (s.isAllDay || s.dateIso !== dateIso) continue;
    const e = parseIsoToTimeZoneInfo(ev.end, timeZone);
    const endMin = e.dateIso === s.dateIso ? e.minutesSinceMidnight : 1440;
    if (endMin - s.minutesSinceMidnight <= 1) continue;
    out.push([s.minutesSinceMidnight, endMin - 1]);
  }
  return out;
}

const previousIso = (iso: string): string =>
  new Date(Date.parse(`${iso}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Post-midnight tail [0, end] of events that started the evening before `dateIso`. */
export function calendarTailBlocks(events: TimedEvent[], dateIso: string, timeZone: string): MinuteBlock[] {
  const prev = previousIso(dateIso);
  const out: MinuteBlock[] = [];
  for (const ev of events) {
    if (ev.status === 'cancelled' || !ev.start || !ev.end || isAllDayLike(ev)) continue;
    const s = parseIsoToTimeZoneInfo(ev.start, timeZone);
    if (s.isAllDay || s.dateIso !== prev) continue;
    const e = parseIsoToTimeZoneInfo(ev.end, timeZone);
    if (e.dateIso !== dateIso || e.minutesSinceMidnight < 1) continue;
    out.push([0, e.minutesSinceMidnight - 1]);
  }
  return out;
}

import type { GoogleCalendarEventItem, ScheduleBlock } from '../../types/dayrhythm';
import { parseIsoToTimeZoneInfo } from '../prayerEngine';
import { cleanCalendarText } from '../../services/apiClient';
import { extractEmojiPair } from '../../utils/appHelpers';
import { isDayLongEvent, isEventOnDate } from './eventOnDate';
import { filterOutLegacyMedicationEvents } from './medicationCalendarFilter';

/**
 * Calendar events on `dateIso` as schedule blocks (shared by today and tomorrow). An event that crossed
 * midnight into `dateIso` shows its tail from 00:00 under the same id.
 */
export function calendarEventsToBlocks(
  events: GoogleCalendarEventItem[],
  dateIso: string,
  timeZone: string
): ScheduleBlock[] {
  return filterOutLegacyMedicationEvents(events)
    .map((ev): ScheduleBlock | null => {
      const startInfo = parseIsoToTimeZoneInfo(ev.start, timeZone);
      const endInfo = ev.end ? parseIsoToTimeZoneInfo(ev.end, timeZone) : null;
      const isAllDay = Boolean(startInfo.isAllDay || ev.isAllDay);
      const isDayLong = isDayLongEvent(ev);
      const allDayMatches = isDayLong ? isEventOnDate(ev, dateIso, timeZone) : isAllDay && (
        endInfo && endInfo.dateIso > startInfo.dateIso
          ? dateIso >= startInfo.dateIso && dateIso < endInfo.dateIso
          : startInfo.dateIso === dateIso
      );
      const isTail =
        !isAllDay && !isDayLong && startInfo.dateIso < dateIso && endInfo?.dateIso === dateIso &&
        endInfo.minutesSinceMidnight > 1;
      if (!allDayMatches && startInfo.dateIso !== dateIso && !isTail) return null;
      const startsHere = startInfo.dateIso === dateIso;
      let durationMin = 0;
      if (isDayLong) {
        durationMin = 0;
      } else if (isTail) {
        durationMin = endInfo!.minutesSinceMidnight;
      } else if (!startInfo.isAllDay && endInfo && endInfo.dateIso === startInfo.dateIso) {
        const wall = endInfo.minutesSinceMidnight - startInfo.minutesSinceMidnight;
        // Across the repeated autumn hour the clock runs backwards: use the real length.
        const diff = wall > 0 ? wall : Math.round((Date.parse(ev.end!) - Date.parse(ev.start)) / 60_000);
        durationMin = diff <= 1 ? 0 : diff;
      } else if (!startInfo.isAllDay && ev.start && ev.end) {
        const diff = Math.round((new Date(ev.end).getTime() - new Date(ev.start).getTime()) / 60_000);
        durationMin = diff <= 1 ? 0 : diff;
      }
      const blockId = `gcal_${ev.calendarId ?? 'primary'}_${ev.id}`;
      const emojiPair = extractEmojiPair(ev.summary, '📅');
      const combinedDescription = [cleanCalendarText(ev.description), ev.location ? `📍 ${ev.location}` : '']
        .filter(Boolean)
        .join('\n');
      return {
        id: blockId,
        emojiPair,
        categoryAr: ev.summary,
        categoryEn: ev.summary,
        startMin: isTail || (isDayLong && !startsHere) ? 0 : startInfo.minutesSinceMidnight,
        durationMin,
        minDurationMin: Math.min(15, durationMin),
        isAnchor: emojiPair.includes('🕌'),
        travelGroup: emojiPair.includes('🕌') ? 'ANCHOR' : 'B_WORK',
        canShiftEvening: !emojiPair.includes('🕌'),
        completed: false,
        deleted: false,
        googleEventId: ev.id,
        googleCalendarId: ev.calendarId ?? 'primary',
        calendarTitle: ev.calendarTitle,
        calendarColor: ev.calendarColor,
        googleHtmlLink: ev.htmlLink,
        dateIso,
        isMidnightTail: isTail,
        startIso: ev.start,
        endIso: ev.end,
        isAllDay: startInfo.isAllDay || ev.isAllDay || isDayLong,
        ...(isDayLong && startsHere && { ringsAtStart: true as const }),
        description: combinedDescription,
        source: 'google_calendar',
      };
    })
    .filter((x): x is ScheduleBlock => x !== null);
}

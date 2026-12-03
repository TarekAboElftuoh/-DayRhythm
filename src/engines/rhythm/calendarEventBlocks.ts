import type { GoogleCalendarEventItem, ScheduleBlock } from '../../types/dayrhythm';
import { parseIsoToTimeZoneInfo } from '../prayerEngine';
import { cleanCalendarText } from '../../services/apiClient';
import { extractEmojiPair } from '../../utils/appHelpers';
import { filterOutLegacyMedicationEvents } from './medicationCalendarFilter';

/** Calendar events starting on `dateIso` as schedule blocks (shared by today and tomorrow). */
export function calendarEventsToBlocks(
  events: GoogleCalendarEventItem[],
  dateIso: string,
  timeZone: string
): ScheduleBlock[] {
  return filterOutLegacyMedicationEvents(events)
    .map((ev): ScheduleBlock | null => {
      const startInfo = parseIsoToTimeZoneInfo(ev.start, timeZone);
      if (startInfo.dateIso !== dateIso) return null;
      const endInfo = ev.end ? parseIsoToTimeZoneInfo(ev.end, timeZone) : null;
      let durationMin = 0;
      if (!startInfo.isAllDay && endInfo && endInfo.dateIso === startInfo.dateIso) {
        const diff = endInfo.minutesSinceMidnight - startInfo.minutesSinceMidnight;
        durationMin = diff <= 1 ? 0 : diff;
      } else if (!startInfo.isAllDay && ev.start && ev.end) {
        const diff = Math.round((new Date(ev.end).getTime() - new Date(ev.start).getTime()) / 60_000);
        durationMin = diff <= 1 || diff >= 1440 ? 0 : diff;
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
        startMin: startInfo.minutesSinceMidnight,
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
        dateIso: startInfo.dateIso,
        startIso: ev.start,
        endIso: ev.end,
        isAllDay: startInfo.isAllDay || ev.isAllDay,
        description: combinedDescription,
        source: 'google_calendar',
      };
    })
    .filter((x): x is ScheduleBlock => x !== null);
}

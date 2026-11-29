import type { GoogleCalendarEventItem } from '../../types/dayrhythm';

/**
 * Medications & Supplements are native to DayRhythm and no longer push to Google Calendar.
 * Events created by the old sync carry the 💊 title prefix (and the "موعد علاج/مكمل" description
 * marker). They are ignored when merging Calendar events into the Schedule Grid so legacy copies
 * never duplicate native medication blocks.
 */
export function isLegacyMedicationCalendarEvent(
  ev: Pick<GoogleCalendarEventItem, 'summary' | 'description'>
): boolean {
  if ((ev.summary || '').trimStart().startsWith('💊')) return true;
  return (ev.description || '').includes('موعد علاج/مكمل');
}

export function filterOutLegacyMedicationEvents<T extends Pick<GoogleCalendarEventItem, 'summary' | 'description'>>(
  events: T[]
): T[] {
  return events.filter((ev) => !isLegacyMedicationCalendarEvent(ev));
}

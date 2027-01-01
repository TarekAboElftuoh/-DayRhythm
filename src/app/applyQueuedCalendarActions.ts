import type { CalendarActionProposal, GoogleCalendarEventItem } from '../types/dayrhythm';
import { computeEventRangeInTimeZone } from '../engines/prayerEngine';
import { setEventOverlap } from '../engines/rhythm/eventOverlapPrefs';
import { calendarEventKey, calendarQueueOp } from './coalesceCalendarQueue';
import { readGoogleOfflineQueue } from '../utils/appHelpers/googleActions';

const pendingPatches = new Map<string, Promise<unknown>>();

export async function serializeCalendarPatches<T>(actions: CalendarActionProposal[], patch: () => Promise<T>): Promise<T> {
  const keys = actions.flatMap((a) => a.eventId ? [calendarEventKey(a.calendarId, a.eventId)] : []);
  const previous = keys.flatMap((key) => pendingPatches.get(key) ?? []);
  const current = previous.length > 0 ? Promise.allSettled(previous).then(patch) : patch();
  for (const key of keys) pendingPatches.set(key, current);
  try {
    return await current;
  } finally {
    for (const key of keys) {
      if (pendingPatches.get(key) === current) pendingPatches.delete(key);
    }
  }
}

export function applySyncedCalendarUpdates(
  events: GoogleCalendarEventItem[],
  actions: CalendarActionProposal[],
  activeTimeZone: string
): GoogleCalendarEventItem[] {
  return events.map((event) => {
    const action = actions.find((a) => (a.operation === 'update' || a.operation === 'shift') && a.eventId === event.id &&
      (a.calendarId ?? 'primary') === (event.calendarId ?? 'primary'));
    if (!action) return event;
    const range = action.dateIso && action.startTime24
      ? computeEventRangeInTimeZone(action.dateIso, action.startTime24, action.durationMinutes, activeTimeZone)
      : undefined;
    return {
      ...event,
      summary: action.preserveTitle ? event.summary : action.title,
      description: action.description ?? event.description,
      ...(range && { start: range.startDateTime, end: range.endDateTime }),
    };
  }).sort((a, b) => a.start.localeCompare(b.start));
}

export function applyQueuedCalendarActions(
  prev: GoogleCalendarEventItem[],
  resolved: CalendarActionProposal[],
  activeTimeZone: string
): GoogleCalendarEventItem[] {
  const deleteIds = new Set(resolved.flatMap((a) => a.operation === 'delete' ? [calendarEventKey(a.calendarId, a.eventId)] : []));
  const kept = applySyncedCalendarUpdates(prev.filter((e) => !deleteIds.has(calendarEventKey(e.calendarId, e.id))), resolved, activeTimeZone);
  const created = resolved
    .flatMap((a, i) => {
      if (a.operation !== 'create' || !a.dateIso || !a.startTime24) return [];
      const id = a.clientEventId || `queued-${Date.now()}-${i}`;
      if (deleteIds.has(calendarEventKey(a.calendarId, id))) return [];
      const { startDateTime, endDateTime } = computeEventRangeInTimeZone(
        a.dateIso, a.startTime24, a.durationMinutes, activeTimeZone
      );
      if (a.allowOverlap) setEventOverlap(id, true);
      return [{
        id,
        calendarId: a.calendarId || 'primary',
        summary: a.title,
        description: a.description || '',
        start: startDateTime,
        end: endDateTime,
        isAllDay: false,
      }];
    });
  return [...kept.filter((e) => !created.some((c) => c.id === e.id && c.calendarId === (e.calendarId || 'primary'))), ...created]
    .sort((x, y) => x.start.localeCompare(y.start));
}

/** Applies edits on top of a list that may already hold them (Google names the main calendar by its address). */
export function overlayCalendarActions(
  events: GoogleCalendarEventItem[], actions: CalendarActionProposal[], activeTimeZone: string
): GoogleCalendarEventItem[] {
  return actions.reduce((list, a) => a.operation === 'create' && (!a.clientEventId || list.some((e) => e.id === a.clientEventId))
    ? list : applyQueuedCalendarActions(list, [a], activeTimeZone), events);
}

/** Keeps edits still waiting for Google on screen when the list is replaced by a saved or freshly read one. */
export function overlayQueuedCalendar(events: GoogleCalendarEventItem[], activeTimeZone: string): GoogleCalendarEventItem[] {
  return overlayCalendarActions(events, readGoogleOfflineQueue().filter(calendarQueueOp).flatMap((op) => op.actions), activeTimeZone);
}

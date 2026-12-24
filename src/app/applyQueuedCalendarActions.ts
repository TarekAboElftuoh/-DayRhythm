import type { CalendarActionProposal, GoogleCalendarEventItem } from '../types/dayrhythm';
import { computeEventRangeInTimeZone } from '../engines/prayerEngine';
import { setEventOverlap } from '../engines/rhythm/eventOverlapPrefs';

const pendingPatches = new Map<string, Promise<unknown>>();

export async function serializeCalendarPatches<T>(actions: CalendarActionProposal[], patch: () => Promise<T>): Promise<T> {
  const keys = actions.flatMap((a) => a.eventId ? [`${a.calendarId ?? 'primary'}:${a.eventId}`] : []);
  const previous = keys.map((key) => pendingPatches.get(key));
  const current = Promise.allSettled(previous).then(patch);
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
      summary: action.title,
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
  const deleteIds = new Set(resolved.filter((a) => a.operation === 'delete').map((a) => a.eventId));
  const kept = prev.filter((e) => !deleteIds.has(e.id));
  const created = resolved
    .flatMap((a, i) => {
      if (a.operation !== 'create' || !a.dateIso || !a.startTime24) return [];
      const { startDateTime, endDateTime } = computeEventRangeInTimeZone(
        a.dateIso, a.startTime24, a.durationMinutes, activeTimeZone
      );
      const id = 'queued-' + Date.now() + '-' + i;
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
  return [...kept, ...created].sort((x, y) => x.start.localeCompare(y.start));
}

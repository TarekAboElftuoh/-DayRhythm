import type React from 'react';
import type { CalendarActionProposal, GoogleCalendarEventItem } from '../types/dayrhythm';
import { applySyncedCalendarUpdates } from './applyQueuedCalendarActions';
import { calendarEventKey, calendarQueueOp } from './coalesceCalendarQueue';
import { readGoogleOfflineQueue } from '../utils/appHelpers/googleActions';

type SetEvents = React.Dispatch<React.SetStateAction<GoogleCalendarEventItem[]>>;

interface RefreshState {
  running: boolean;
  next: (() => Promise<void>) | null;
  /** Writes Google accepted while refreshing; a fetch that started earlier must not hide them. */
  written: CalendarActionProposal[][];
}

const states = new WeakMap<object, RefreshState>();

export function applyWrittenActions(
  events: GoogleCalendarEventItem[], actions: CalendarActionProposal[], timeZone: string
): GoogleCalendarEventItem[] {
  const deleted = new Set(actions.flatMap((a) => a.operation === 'delete' && a.eventId
    ? [calendarEventKey(a.calendarId, a.eventId)] : []));
  return applySyncedCalendarUpdates(events.filter((e) => !deleted.has(calendarEventKey(e.calendarId, e.id))), actions, timeZone);
}

export function withPendingCalendarEdits(timeZone: string, setEvents: SetEvents, write: (events: GoogleCalendarEventItem[]) => GoogleCalendarEventItem[]) {
  const pending = readGoogleOfflineQueue().filter(calendarQueueOp).flatMap((op) => op.actions);
  setEvents((prev) => pending.reduce((events, action) => applyWrittenActions(events, [action], timeZone), write(prev)));
}

/** Adds rows Google just created, replacing the placeholder rows shown while they waited in the queue. */
export function mergeCreatedEvents(
  events: GoogleCalendarEventItem[], created: GoogleCalendarEventItem[]
): GoogleCalendarEventItem[] {
  const kept = events.filter((e) => !created.some((c) => c.id === e.id ||
    (e.id.startsWith('queued-') && e.summary === c.summary && e.start === c.start)));
  return [...kept, ...created].sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * Re-reads the calendar behind a finished write, never in front of the next one. One fetch runs at a time per
 * `owner`; writes that land meanwhile share a single follow-up fetch.
 */
export function refreshCalendarAfterWrite(
  owner: object, actions: CalendarActionProposal[], timeZone: string, fetchEvents: () => Promise<void>, setEvents: SetEvents
): void {
  const state = states.get(owner) ?? { running: false, next: null, written: [] };
  states.set(owner, state);
  state.written.push(actions);
  state.next = fetchEvents;
  if (state.running) return;
  state.running = true;
  void (async () => {
    while (state.next) {
      const run = state.next;
      state.next = null;
      try { await run(); } catch { /* the next refresh repairs the list */ }
      const written = [...state.written];
      withPendingCalendarEdits(timeZone, setEvents, (prev) =>
        written.reduce((list, acts) => applyWrittenActions(list, acts, timeZone), prev));
    }
    state.written = [];
    state.running = false;
  })();
}

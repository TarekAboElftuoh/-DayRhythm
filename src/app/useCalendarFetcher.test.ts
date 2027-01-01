import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoogleCalendarEventItem } from '../types/dayrhythm';

vi.mock('react', () => ({ useCallback: (fn: unknown) => fn }));
vi.mock('../services/googleCalendarAuth', () => ({ getCalendarAccessToken: () => 'tok', getOrRefreshCalendarAccessToken: async () => 'tok' }));
vi.mock('../services/api/transport', () => ({ hasSameOriginBackend: () => false }));
vi.mock('../services/firebaseIdToken', () => ({ getFirebaseIdToken: vi.fn() }));

import { useCalendarFetcher } from './useCalendarFetcher';
import { writeGoogleOfflineQueue } from '../utils/appHelpers/googleActions';

const row = (id: string, calendarId: string): GoogleCalendarEventItem => ({
  id, calendarId, summary: id, description: '', start: '2026-12-24T10:00:00+02:00', end: '2026-12-24T10:30:00+02:00', isAllDay: false,
});
let status: Record<string, number>;

async function fetchInto(events: GoogleCalendarEventItem[]) {
  let list = events;
  await useCalendarFetcher({
    activeTimeZone: 'Africa/Cairo', recentlyCreatedEventIdsRef: { current: new Set() }, setLoadingEvents: vi.fn(), onWorkspaceOnline: vi.fn(),
    setCalendarList: vi.fn(), handleWorkspaceUnauthorized: vi.fn(),
    setCalendarEvents: (n) => { list = typeof n === 'function' ? n(list) : n; },
  })();
  return list.map((e) => e.id).sort();
}

beforeEach(() => {
  status = { 'me@x.y': 200, holidays: 200 };
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.includes('calendarList')) {
      return { ok: true, status: 200, json: async () => ({ items: [{ id: 'me@x.y', primary: true }, { id: 'holidays' }] }) };
    }
    const cal = decodeURIComponent(url.split('/calendars/')[1].split('/events')[0]);
    const code = status[cal];
    return { ok: code < 400, status: code, json: async () => ({ items: [{ id: `new-${cal}`, summary: 'x', start: { dateTime: '2026-12-24T12:00:00+02:00' } }] }) };
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('re-reading Google Calendar', () => {
  it('shows new events of the main calendar when another calendar fails, and keeps the failed one', async () => {
    status.holidays = 404;
    expect(await fetchInto([row('old', 'me@x.y'), row('eid', 'holidays')])).toEqual(['eid', 'new-me@x.y']);
  });

  it('keeps the list as it was when every calendar fails', async () => {
    status = { 'me@x.y': 500, holidays: 500 };
    expect(await fetchInto([row('old', 'me@x.y')])).toEqual(['old']);
  });

  it('keeps an event that still waits in the queue on screen', async () => {
    writeGoogleOfflineQueue([{ id: 'q_1', kind: 'calendar', createdAtMs: 1, actions: [{
      operation: 'create', calendarId: 'primary', title: 'منتظر', clientEventId: 'abc', dateIso: '2026-12-24', startTime24: '15:00', durationMinutes: 30,
    }] }]);
    expect(await fetchInto([])).toEqual(['abc', 'new-holidays', 'new-me@x.y']);
  });
});

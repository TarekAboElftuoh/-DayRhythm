import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import type { CalendarActionProposal, GoogleCalendarEventItem, ScheduleBlock } from '../types/dayrhythm';

const m = vi.hoisted(() => ({
  cached: null as string | null,
  refresh: vi.fn<(o?: { retryNow?: boolean }) => Promise<string | null>>(async () => null),
  idToken: vi.fn(async () => 'id-tok'),
  api: vi.fn(),
  effects: [] as Array<() => void>,
  count: vi.fn(),
}));

vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useRef: (v: unknown) => ({ current: v }),
  useState: (init: unknown) => {
    const value = typeof init === 'function' ? (init as () => unknown)() : init;
    return [value, typeof value === 'number' ? m.count : vi.fn()];
  },
  useEffect: (effect: () => void) => m.effects.push(effect),
}));
vi.mock('../services/googleCalendarAuth', () => ({
  getCalendarAccessToken: () => m.cached,
  getOrRefreshCalendarAccessToken: async (o?: { retryNow?: boolean }) => m.cached ?? m.refresh(o),
}));
vi.mock('../services/api/transport', () => ({ apiFetchJson: m.api, hasSameOriginBackend: () => false }));
vi.mock('../services/firebaseIdToken', () => ({ getFirebaseIdToken: m.idToken }));
vi.mock('./useDayTaskActionExecutor', () => ({ useDayTaskActionExecutor: () => vi.fn() }));
vi.mock('./useAlertSnoozeHandler', () => ({ cancelTargetAlarms: vi.fn() }));

import { useCalendarActionExecutor, type UseCalendarActionExecutorParams } from './useCalendarActionExecutor';
import { useWorkspaceActions, type UseWorkspaceActionsParams } from './useWorkspaceActions';
import { readGoogleOfflineQueue, writeGoogleOfflineQueue } from '../utils/appHelpers/googleActions';
import { useTimelineMoves } from '../components/dashboard/useTimelineMoves';

const user = { uid: 'u1', email: 'a@b.c' } as User;
const create = (title: string): CalendarActionProposal => ({
  operation: 'create', calendarId: 'primary', title, dateIso: '2026-12-24', startTime24: '15:00', durationMinutes: 30,
});
const reply = (status: number, body: object = {}) => ({ ok: status < 400, status, json: async () => body });
const googleFetch = vi.fn<(url: string, init: RequestInit) => Promise<ReturnType<typeof reply>>>();
const sent = () => googleFetch.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as { id?: string; summary: string });
/** Drains promise callbacks only: the clock is frozen, so a hidden delay would leave the assertion failing. */
const settle = async () => { for (let i = 0; i < 60; i += 1) await Promise.resolve(); };

function setup(linkState: UseWorkspaceActionsParams['googleLinkState'] = 'online', initial: GoogleCalendarEventItem[] = []) {
  const view = { events: initial };
  const setCalendarEvents = (n: React.SetStateAction<GoogleCalendarEventItem[]>) => {
    view.events = typeof n === 'function' ? n(view.events) : n;
  };
  const fetchCalendarEvents = vi.fn(() => new Promise<void>(() => {}));
  const { executeCalendarActionsNow } = useCalendarActionExecutor({
    activeTimeZone: 'Africa/Cairo', get calendarEvents() { return view.events; }, firebaseUser: user, clientIdRef: { current: 'c' },
    recentlyCreatedEventIdsRef: { current: new Set() }, acknowledgedBlockIdsRef: { current: new Set() },
    setOfflineBlocks: vi.fn(), setCalendarEvents, setCompletedOverrides: vi.fn(), setLastDeletedWorkspaceItem: vi.fn(),
    handleWorkspaceUnauthorized: () => { m.cached = null; }, fetchCalendarEvents, emitCrossDeviceSync: vi.fn(),
    appendChangelog: vi.fn(), showToast: vi.fn(),
  } as unknown as UseCalendarActionExecutorParams);
  const api = useWorkspaceActions({
    activeTimeZone: 'Africa/Cairo', authUser: user, needsAuth: false, googleLinkState: linkState, get calendarEvents() { return view.events; },
    dayTasks: {} as never, lastDeletedWorkspaceItem: null, restoredOpIdsRef: { current: new Set() }, setCalendarEvents,
    setLastDeletedWorkspaceItem: vi.fn(), executeCalendarActionsNow, showToast: vi.fn(),
  });
  return { save: api.handleExecuteCalendarActions, flush: api.handleSyncPendingGoogleOps, view, fetchCalendarEvents };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  m.effects.length = 0;
  m.cached = 'tok';
  m.refresh.mockResolvedValue(null);
  googleFetch.mockReset().mockImplementation(async () => reply(200, { id: 'g1' }));
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('fetch', googleFetch);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('saving an event pushes it to Google at once', () => {
  it('finishes the save without a Firebase lookup or waiting for the calendar re-read', async () => {
    const s = setup();
    await expect(s.save([create('اجتماع')])).resolves.toMatchObject({ googleSynced: true });
    expect(sent().map((b) => b.summary)).toEqual(['اجتماع']);
    expect(m.idToken).not.toHaveBeenCalled();
    expect(m.api).not.toHaveBeenCalled();
    expect(s.fetchCalendarEvents).toHaveBeenCalledTimes(1);
    expect(s.view.events.map((e) => e.id)).toEqual(['g1']);
  });

  it('sends directly when the link state is stale but the token works', async () => {
    await expect(setup('unlinked').save([create('موعد')])).resolves.toMatchObject({ googleSynced: true });
    expect(googleFetch).toHaveBeenCalledTimes(1);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
  });

  it('queues without a token, then flushes the moment the renewed token arrives', async () => {
    m.cached = null;
    let arrive: (t: string) => void = () => {};
    m.refresh.mockImplementation(() => new Promise((r) => { arrive = (t) => { m.cached = t; r(t); }; }));
    const s = setup('unlinked');
    await expect(s.save([create('درس')])).resolves.toMatchObject({ queued: true });
    expect(readGoogleOfflineQueue()[0].actions[0]).toMatchObject({ clientEventId: s.view.events[0].id });
    expect(m.refresh).toHaveBeenCalledWith({ retryNow: true });
    expect(googleFetch).not.toHaveBeenCalled();
    arrive('fresh');
    await settle();
    expect(googleFetch).toHaveBeenCalledTimes(1);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
    expect(s.view.events.map((e) => e.id)).toEqual(['g1']);
  });

  it('retries a dropped request at once with the same id, and a 409 counts as saved', async () => {
    googleFetch.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(reply(409));
    const s = setup();
    await expect(s.save([create('مكالمة')])).resolves.toMatchObject({ queued: true });
    await settle();
    const ids = sent().map((b) => b.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toMatch(/^[0-9a-v]{5,}$/);
    expect(ids[1]).toBe(ids[0]);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
    expect(s.view.events.map((e) => e.id)).toEqual([ids[0]]);
  });

  it('sends an edit queued during a flush in the same pass, exactly once', async () => {
    m.cached = null;
    m.refresh.mockImplementation(async () => (m.cached = 'fresh'));
    let release: () => void = () => {};
    googleFetch.mockImplementationOnce(() => new Promise((r) => { release = () => r(reply(200, { id: 'a' })); }));
    const s = setup('unlinked');
    await s.save([create('أول')]);
    await settle();
    m.cached = null;
    await s.save([create('ثان')]);
    await settle();
    expect(googleFetch).toHaveBeenCalledTimes(1);
    release();
    await settle();
    expect(sent().map((b) => b.summary)).toEqual(['أول', 'ثان']);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
  });

  it('replaces an older queued rename with the latest title', async () => {
    const ev = { id: 'g9', calendarId: 'primary', summary: 'قديم', start: '2026-12-24T10:00:00+02:00', end: '2026-12-24T10:30:00+02:00' } as GoogleCalendarEventItem;
    const edit = (title: string): CalendarActionProposal => ({ operation: 'update', eventId: 'g9', calendarId: 'primary', title });
    writeGoogleOfflineQueue([{ id: 'q1', kind: 'calendar', actions: [edit('وسط')], createdAtMs: 1 }]);
    const s = setup('online', [ev]);
    await s.save([edit('جديد')]);
    await settle();
    expect(sent().map((b) => b.summary)).toEqual(['جديد']);
    expect(s.view.events[0].summary).toBe('جديد');
  });
});

describe('calendar queue preserves timeline edits', () => {
  it.each(['offline', 'awaiting session'] as const)('cancels an edited queued create on delete while %s', async (state) => {
    const offline = state === 'offline';
    vi.stubGlobal('navigator', { onLine: !offline });
    m.cached = offline ? 'tok' : null;
    const s = setup('unlinked');
    await s.save([create('موعد')]);
    const { id: eventId, summary: title } = s.view.events[0];
    await s.save([{ operation: 'update', eventId, title: 'تعديل' }], { silent: true });
    expect(readGoogleOfflineQueue()).toHaveLength(1);
    expect(readGoogleOfflineQueue()[0].actions[0]).toMatchObject({ operation: 'create', title: 'تعديل', clientEventId: eventId });
    await s.save([{ operation: 'delete', eventId, title }]);
    expect(s.view.events).toEqual([]);
    expect(readGoogleOfflineQueue()).toEqual([]);
    expect(m.count).toHaveBeenLastCalledWith(0);
    m.cached = 'fresh';
    vi.stubGlobal('navigator', { onLine: true });
    await s.flush();
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it('cancels a second insert while the first insert from the same batch is in flight', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const s = setup();
    await s.save([create('أول'), create('ثان')]);
    const second = s.view.events.find((e) => e.summary === 'ثان')!;
    let release = () => {};
    googleFetch.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(reply(200, { id: 'first' })); }));
    vi.stubGlobal('navigator', { onLine: true });
    const flush = s.flush();
    await settle();
    expect(sent().map((b) => b.summary)).toEqual(['أول']);
    await s.save([{ operation: 'delete', eventId: second.id, title: second.summary }]);
    release();
    await flush;
    expect(googleFetch).toHaveBeenCalledTimes(1);
    expect(s.view.events.map((e) => e.summary)).toEqual(['أول']);
    expect(readGoogleOfflineQueue()).toEqual([]);
  });

  it.each(['offline', 'expired', 'rejected token'] as const)('accepts moves and renames while %s and sends the latest fields', async (state) => {
    const offline = state === 'offline';
    vi.stubGlobal('navigator', { onLine: !offline });
    m.cached = state === 'expired' ? null : 'tok';
    if (state === 'rejected token') googleFetch.mockResolvedValueOnce(reply(401));
    const id = 'g9';
    const s = setup('online', [{ id, calendarId: 'primary', summary: 'قديم', description: '', start: '2026-12-24T10:00:00+02:00', end: '2026-12-24T10:30:00+02:00' }]);
    for (const effect of m.effects) effect();
    const showToast = vi.fn();
    const moves = useTimelineMoves({
      targetDate: '2026-12-24', calendarConnected: true, setIsSyncingAutoPlace: vi.fn(),
      setAutoPlacedBlockStarts: vi.fn(), setUnplacedLocalBlockIds: vi.fn(), onExecuteCalendarActions: s.save, showToast,
    });
    const scheduleBlock = { id: 'gcal_primary_g9', googleEventId: id } as ScheduleBlock;
    const item = { kind: 'event' as const, title: 'قديم', durationMin: 30, scheduleBlock };
    await moves.handleCommitTimelineItemMove(item, { startMin: 660, time24: '11:00' });
    await expect(moves.handleUpdateEventDetails(item, { title: 'وسط', description: 'وصف' })).resolves.toBe(true);
    await moves.handleCommitTimelineItemMove({ ...item, durationMin: 45 }, { startMin: 720, time24: '12:00' });
    expect(s.view.events[0].summary).toBe('وسط');
    await expect(moves.handleUpdateEventDetails(item, { title: 'جديد' })).resolves.toBe(true);
    expect(showToast).not.toHaveBeenCalled();
    expect(s.view.events[0]).toMatchObject({ summary: 'جديد', description: 'وصف', start: '2026-12-24T12:00:00+02:00', end: '2026-12-24T12:45:00+02:00' });
    expect(readGoogleOfflineQueue()).toHaveLength(1);
    expect(readGoogleOfflineQueue()[0].actions).toEqual([expect.objectContaining({
      eventId: id, title: 'جديد', description: 'وصف', startTime24: '12:00', durationMinutes: 45,
    })]);
    googleFetch.mockClear();
    vi.stubGlobal('navigator', { onLine: true });
    m.cached = 'fresh';
    window.dispatchEvent(new Event(offline ? 'online' : 'dayrhythm:google-token-refreshed'));
    await settle();
    expect(googleFetch).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('/events/g9'), expect.objectContaining({ method: 'PATCH' }));
    expect(sent()[0]).toMatchObject({ summary: 'جديد', description: 'وصف', start: { dateTime: '2026-12-24T12:00:00+02:00' } });
    expect(readGoogleOfflineQueue()).toEqual([]);
    expect(m.count).toHaveBeenLastCalledWith(0);
  });
});

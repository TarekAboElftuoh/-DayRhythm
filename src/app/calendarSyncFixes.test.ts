import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import type { CalendarActionProposal } from '../types/dayrhythm';

const mocks = vi.hoisted(() => ({
  getToken: vi.fn<() => string | null>(() => null),
  getOrRefreshToken: vi.fn<() => Promise<string | null>>(async () => null),
  refreshInteractive: vi.fn(),
  signInInteractive: vi.fn(),
  apiFetch: vi.fn(),
  effects: [] as Array<() => void | (() => void)>,
  listeners: new Map<string, Set<EventListener>>(),
}));

vi.mock('react', () => ({
  useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  useRef: <T,>(v: T) => ({ current: v }),
  useState: <T,>(init: T | (() => T)) => [typeof init === 'function' ? (init as () => T)() : init, vi.fn()],
  useEffect: (fn: () => void | (() => void)) => { mocks.effects.push(fn); },
}));
vi.mock('../services/googleCalendarAuth', () => ({
  getCalendarAccessToken: mocks.getToken,
  getOrRefreshCalendarAccessToken: mocks.getOrRefreshToken,
  refreshGoogleCalendarToken: mocks.refreshInteractive,
  signInWithGoogleCalendar: mocks.signInInteractive,
}));
vi.mock('../services/googleOfflineAccess', () => ({
  isPermanentLinkAvailable: () => false,
  startPermanentLink: vi.fn(),
}));
vi.mock('../services/googleOfflineRefresh', () => ({ linkStateAfterFailure: () => () => 'unlinked' as const }));
vi.mock('../services/api/transport', () => ({ apiFetchJson: mocks.apiFetch, hasSameOriginBackend: () => true }));
vi.mock('../services/firebaseIdToken', () => ({ getFirebaseIdToken: async () => 'id-tok' }));
vi.mock('./useDayTaskActionExecutor', () => ({ useDayTaskActionExecutor: () => vi.fn() }));
vi.mock('./useAlertSnoozeHandler', () => ({ cancelTargetAlarms: vi.fn() }));

import { executeCalendarDirect } from './googleWorkspaceDirect';
import { useCalendarActionExecutor, type UseCalendarActionExecutorParams } from './useCalendarActionExecutor';
import { useWorkspaceActions, type UseWorkspaceActionsParams } from './useWorkspaceActions';
import { useWorkspaceRefresh } from './useWorkspaceRefresh';
import { readGoogleFailedEdits, readGoogleOfflineQueue, writeGoogleOfflineQueue } from '../utils/appHelpers/googleActions';

const createEv: CalendarActionProposal = {
  operation: 'create', calendarId: 'primary', title: 'اجتماع الفريق',
  dateIso: '2026-12-24', startTime24: '14:00', durationMinutes: 45,
};
const fakeUser = { uid: 'u1', email: 'tarek@example.com' } as User;

function workspaceParams(overrides: Partial<UseWorkspaceActionsParams>): UseWorkspaceActionsParams {
  return {
    activeTimeZone: 'Africa/Cairo', authUser: fakeUser, needsAuth: false, googleLinkState: 'online',
    calendarEvents: [], dayTasks: {} as never, lastDeletedWorkspaceItem: null,
    restoredOpIdsRef: { current: new Set() }, setCalendarEvents: vi.fn(), setLastDeletedWorkspaceItem: vi.fn(),
    executeCalendarActionsNow: vi.fn(async () => ({ googleSynced: true, results: [] })), showToast: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getToken.mockReturnValue(null);
  mocks.getOrRefreshToken.mockResolvedValue(null);
  mocks.effects = [];
  mocks.listeners = new Map();
  const mem = new Map<string, string>();
  const storage = {
    get length() { return mem.size; }, clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null,
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  } as Storage;
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', {
    localStorage: storage,
    addEventListener: (t: string, fn: EventListener) => { (mocks.listeners.get(t) ?? mocks.listeners.set(t, new Set()).get(t)!).add(fn); },
    removeEventListener: (t: string, fn: EventListener) => { mocks.listeners.get(t)?.delete(fn); },
    dispatchEvent: (ev: Event) => { mocks.listeners.get(ev.type)?.forEach((fn) => fn(ev)); return true; },
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

async function runPendingEffects() {
  for (const fn of mocks.effects.splice(0)) fn();
  await new Promise((r) => setTimeout(r, 0));
}

describe('calendar sync verified fixes', () => {
  it('replaces a legacy queued create and delete with cleanup of the known Google id', async () => {
    const executeNow = vi.fn(async () => ({ googleSynced: true, results: [] }));
    mocks.getToken.mockReturnValue('valid-tok');
    writeGoogleOfflineQueue([
      { id: 'old-create', kind: 'calendar', createdAtMs: 1000, actions: [{ ...createEv, clientEventId: 'abc123' }] },
      { id: 'old-delete', kind: 'calendar', createdAtMs: 1200, actions: [{
        operation: 'delete', calendarId: 'primary', title: createEv.title, eventId: 'queued-1001-0',
      }] },
    ]);
    useWorkspaceActions(workspaceParams({ executeCalendarActionsNow: executeNow }));
    await runPendingEffects();
    expect(executeNow).toHaveBeenCalledExactlyOnceWith(
      [expect.objectContaining({ operation: 'delete', eventId: 'abc123' })], { alreadyResolved: true },
    );
    expect(readGoogleOfflineQueue()).toEqual([]);
  });

  it('reconnecting via Settings releases blocked link state and flushes queued events', async () => {
    writeGoogleOfflineQueue([{ id: 'q1', kind: 'calendar', actions: [createEv], createdAtMs: 1 }]);
    let linkState: 'online' | 'unlinked' = 'unlinked';
    const executeNow = vi.fn(async () => ({ googleSynced: true, results: [] }));
    const showToast = vi.fn();

    useWorkspaceActions(workspaceParams({ googleLinkState: linkState, executeCalendarActionsNow: executeNow, showToast }));
    await runPendingEffects();
    expect(executeNow).not.toHaveBeenCalled();
    expect(readGoogleOfflineQueue()).toHaveLength(1);

    mocks.refreshInteractive.mockResolvedValueOnce(null);
    mocks.signInInteractive.mockResolvedValueOnce({ user: fakeUser, accessToken: 'fresh-tok' });
    mocks.getToken.mockReturnValue('fresh-tok');
    const fetchEvents = vi.fn(async () => {});
    const { handleRefreshWorkspaceToken } = useWorkspaceRefresh({
      authUser: fakeUser, needsAuth: false, gmailNeedsReauthRef: { current: false }, lastGmailAutoScanMsRef: { current: 0 },
      setGmailError: vi.fn(), setGmailNeedsReauth: vi.fn(), setAuthUser: vi.fn(), setNeedsAuth: vi.fn(),
      setGoogleLinkState: (n) => { linkState = (typeof n === 'function' ? n(linkState) : n) as 'online' | 'unlinked'; },
      onWorkspaceOnline: () => { linkState = 'online'; }, setIsRefreshingWorkspaceToken: vi.fn(),
      fetchCalendarEvents: fetchEvents, fetchGmailDigest: vi.fn(async () => {}), showToast,
    });

    await handleRefreshWorkspaceToken();
    expect(linkState).toBe('online');
    expect(fetchEvents).toHaveBeenCalledWith('fresh-tok');

    useWorkspaceActions(workspaceParams({ googleLinkState: linkState, executeCalendarActionsNow: executeNow, showToast }));
    await runPendingEffects();
    expect(executeNow).toHaveBeenCalledTimes(1);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
  });

  it('queues creates when signed in with an expired token instead of dropping into the demo list', async () => {
    mocks.getOrRefreshToken.mockResolvedValue(null);
    const setOfflineBlocks = vi.fn();
    const handleWorkspaceUnauthorized = vi.fn();
    const showToast = vi.fn();
    const { executeCalendarActionsNow } = useCalendarActionExecutor({
      activeTimeZone: 'Africa/Cairo', calendarEvents: [], firebaseUser: fakeUser,
      clientIdRef: { current: 'c1' }, recentlyCreatedEventIdsRef: { current: new Set() },
      acknowledgedBlockIdsRef: { current: new Set() }, setOfflineBlocks, setCalendarEvents: vi.fn(),
      setCompletedOverrides: vi.fn(), setLastDeletedWorkspaceItem: vi.fn(), handleWorkspaceUnauthorized,
      fetchCalendarEvents: vi.fn(async () => {}), emitCrossDeviceSync: vi.fn(), appendChangelog: vi.fn(), showToast,
    } as UseCalendarActionExecutorParams);

    const actions = useWorkspaceActions(workspaceParams({ executeCalendarActionsNow, showToast }));
    const res = await actions.handleExecuteCalendarActions([createEv]);
    expect(res.queued).toBe(true);
    expect(setOfflineBlocks).not.toHaveBeenCalled();
    expect(handleWorkspaceUnauthorized).toHaveBeenCalledTimes(1);
    expect(readGoogleOfflineQueue()).toHaveLength(1);
    expect(readGoogleOfflineQueue()[0].actions[0]).toMatchObject({ title: 'اجتماع الفريق' });
  });

  it('syncs 💊 / علاج / دواء events directly and isolates a single rejected queue item', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: 'g_pill_1', htmlLink: 'https://cal/1' }) }));
    vi.stubGlobal('fetch', fetchMock);

    const results = await executeCalendarDirect(
      [
        { ...createEv, title: '💊 جلسة علاج طبيعي' },
        { operation: 'update', calendarId: 'primary', eventId: 'g_med_2', title: '💊 شراء دواء', dateIso: '2026-12-24', startTime24: '18:00', durationMinutes: 20 },
      ],
      'valid-tok', 'Africa/Cairo', vi.fn()
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results.map((r) => r.status)).toEqual(['created', 'updated']);

    mocks.getToken.mockReturnValue('valid-tok');
    writeGoogleOfflineQueue([
      { id: 'bad_403', kind: 'calendar', actions: [{ ...createEv, title: 'موعد مرفوض' }], createdAtMs: 1 },
      { id: 'good_2', kind: 'calendar', actions: [{ ...createEv, title: '💊 جلسة علاج طبيعي' }], createdAtMs: 2 },
    ]);
    const executeNow = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status: 403 }))
      .mockResolvedValueOnce({ googleSynced: true, results: [{ operation: 'create', title: '💊 جلسة علاج طبيعي', status: 'created', id: 'g2' }] });

    useWorkspaceActions(workspaceParams({ executeCalendarActionsNow: executeNow }));
    await runPendingEffects();
    expect(executeNow).toHaveBeenCalledTimes(2);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
    expect(readGoogleFailedEdits()).toHaveLength(1);
    expect(readGoogleFailedEdits()[0]).toMatchObject({ id: 'bad_403', status: 403 });
  });
});

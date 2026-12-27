import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import type { CalendarActionProposal } from '../types/dayrhythm';

const mocks = vi.hoisted(() => ({
  getToken: vi.fn<() => string | null>(() => null),
  getOrRefreshToken: vi.fn<() => Promise<string | null>>(async () => null),
  effects: [] as Array<() => void | (() => void)>,
  listeners: new Map<string, Set<EventListener>>(),
  docListeners: new Map<string, Set<EventListener>>(),
  stateValues: [] as unknown[],
  stateIndex: 0,
}));

vi.mock('react', () => ({
  useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  useRef: <T,>(v: T) => ({ current: v }),
  useState: <T,>(init: T | (() => T)) => {
    const idx = mocks.stateIndex++;
    if (!(idx in mocks.stateValues)) {
      mocks.stateValues[idx] = typeof init === 'function' ? (init as () => T)() : init;
    }
    const setter = vi.fn((next: T | ((prev: T) => T)) => {
      mocks.stateValues[idx] = typeof next === 'function' ? (next as (p: T) => T)(mocks.stateValues[idx] as T) : next;
    });
    return [mocks.stateValues[idx], setter];
  },
  useEffect: (fn: () => void | (() => void)) => { mocks.effects.push(fn); },
}));
vi.mock('../services/googleCalendarAuth', () => ({
  getCalendarAccessToken: mocks.getToken,
  getOrRefreshCalendarAccessToken: mocks.getOrRefreshToken,
}));
vi.mock('./useDayTaskActionExecutor', () => ({ useDayTaskActionExecutor: () => vi.fn() }));

import { executeCalendarDirect } from './googleWorkspaceDirect';
import { useWorkspaceActions, type UseWorkspaceActionsParams } from './useWorkspaceActions';
import { readGoogleFailedEdits, readGoogleOfflineQueue, writeGoogleOfflineQueue } from '../utils/appHelpers/googleActions';

const fakeUser = { uid: 'u1', email: 'tarek@example.com' } as User;
const ev = (title: string): CalendarActionProposal => ({
  operation: 'create', calendarId: 'primary', title,
  dateIso: '2026-12-24', startTime24: '15:00', durationMinutes: 30,
});

function params(overrides: Partial<UseWorkspaceActionsParams>): UseWorkspaceActionsParams {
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
  mocks.effects = [];
  mocks.listeners = new Map();
  mocks.docListeners = new Map();
  mocks.stateValues = [];
  mocks.stateIndex = 0;
  const mem = new Map<string, string>();
  const storage = {
    get length() { return mem.size; }, clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null,
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  } as Storage;
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener: (t: string, fn: EventListener) => { (mocks.docListeners.get(t) ?? mocks.docListeners.set(t, new Set()).get(t)!).add(fn); },
    removeEventListener: (t: string, fn: EventListener) => { mocks.docListeners.get(t)?.delete(fn); },
  });
  vi.stubGlobal('window', {
    localStorage: storage,
    addEventListener: (t: string, fn: EventListener) => { (mocks.listeners.get(t) ?? mocks.listeners.set(t, new Set()).get(t)!).add(fn); },
    removeEventListener: (t: string, fn: EventListener) => { mocks.listeners.get(t)?.delete(fn); },
    dispatchEvent: (e: Event) => { mocks.listeners.get(e.type)?.forEach((fn) => fn(e)); return true; },
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('pending-edits pill & stuck queue recovery', () => {
  it('flushes queued edits immediately when tapped while authenticated even if link state was stale', async () => {
    writeGoogleOfflineQueue([{ id: 'q1', kind: 'calendar', actions: [ev('مراجعة')], createdAtMs: 1 }]);
    mocks.getToken.mockReturnValue('valid-tok');
    const onWorkspaceOnline = vi.fn();
    const onReconnectGoogle = vi.fn(async () => {});
    const executeNow = vi.fn(async () => ({ googleSynced: true, results: [] }));

    const api = useWorkspaceActions(params({
      googleLinkState: 'unlinked', onWorkspaceOnline, onReconnectGoogle, executeCalendarActionsNow: executeNow,
    }));
    await api.handleSyncPendingGoogleOps();

    expect(onReconnectGoogle).not.toHaveBeenCalled();
    expect(onWorkspaceOnline).toHaveBeenCalledTimes(1);
    expect(executeNow).toHaveBeenCalledTimes(1);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
  });

  it('triggers reconnect and flushes queued edits when tapped with an expired token', async () => {
    writeGoogleOfflineQueue([{ id: 'q2', kind: 'calendar', actions: [ev('موعد طبيب')], createdAtMs: 2 }]);
    let currentToken: string | null = null;
    mocks.getToken.mockImplementation(() => currentToken);
    mocks.getOrRefreshToken.mockImplementation(async () => currentToken);
    const onReconnectGoogle = vi.fn(async () => { currentToken = 'fresh-tok'; });
    const executeNow = vi.fn(async () => ({ googleSynced: true, results: [] }));

    const api = useWorkspaceActions(params({
      googleLinkState: 'unlinked', onReconnectGoogle, executeCalendarActionsNow: executeNow,
    }));
    await api.handleSyncPendingGoogleOps();

    expect(onReconnectGoogle).toHaveBeenCalledTimes(1);
    expect(executeNow).toHaveBeenCalledTimes(1);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
  });

  it('shows a concise Arabic reason if reconnect finishes without a token instead of staying silent', async () => {
    writeGoogleOfflineQueue([{ id: 'q3', kind: 'calendar', actions: [ev('مكالمة')], createdAtMs: 3 }]);
    mocks.getToken.mockReturnValue(null);
    mocks.getOrRefreshToken.mockResolvedValue(null);
    const onReconnectGoogle = vi.fn(async () => {});

    const api = useWorkspaceActions(params({ googleLinkState: 'unlinked', onReconnectGoogle }));
    await api.handleSyncPendingGoogleOps();

    expect(onReconnectGoogle).toHaveBeenCalledTimes(1);
    expect(mocks.stateValues.some((v) => typeof v === 'string' && v.includes('انتهت جلسة Google'))).toBe(true);
    expect(readGoogleOfflineQueue()).toHaveLength(1);
  });

  it('isolates permanent 400/404 invalid queued items so the queue never stays stuck forever', async () => {
    await expect(
      executeCalendarDirect([{ operation: 'update', calendarId: 'primary', title: 'ناقص' }], 'valid-tok', 'Africa/Cairo', vi.fn())
    ).rejects.toMatchObject({ status: 400 });

    mocks.getToken.mockReturnValue('valid-tok');
    writeGoogleOfflineQueue([
      { id: 'bad_400', kind: 'calendar', actions: [{ operation: 'update', calendarId: 'primary', title: 'ناقص' }], createdAtMs: 1 },
      { id: 'bad_404', kind: 'calendar', actions: [{ operation: 'update', calendarId: 'primary', eventId: 'missing', title: 'محذوف' }], createdAtMs: 2 },
      { id: 'good_3', kind: 'calendar', actions: [ev('موعد سليم')], createdAtMs: 3 },
    ]);
    const executeNow = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('بيانات التعديل غير مكتملة.'), { status: 400 }))
      .mockRejectedValueOnce(Object.assign(new Error('Not Found'), { status: 404 }))
      .mockResolvedValueOnce({ googleSynced: true, results: [] });

    const api = useWorkspaceActions(params({ executeCalendarActionsNow: executeNow }));
    await api.handleSyncPendingGoogleOps();

    expect(executeNow).toHaveBeenCalledTimes(3);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
    expect(readGoogleFailedEdits().map((f) => [f.id, f.status])).toEqual([['bad_400', 400], ['bad_404', 404]]);
  });

  it('auto-flushes on window focus when a valid token exists', async () => {
    writeGoogleOfflineQueue([{ id: 'q_focus', kind: 'calendar', actions: [ev('تركيز')], createdAtMs: 4 }]);
    mocks.getToken.mockReturnValue(null);
    const executeNow = vi.fn(async () => ({ googleSynced: true, results: [] }));

    useWorkspaceActions(params({ googleLinkState: 'unlinked', executeCalendarActionsNow: executeNow }));
    for (const fn of mocks.effects.splice(0)) fn();
    await new Promise((r) => setTimeout(r, 0));
    expect(executeNow).not.toHaveBeenCalled();

    mocks.getToken.mockReturnValue('tok-on-focus');
    window.dispatchEvent(new Event('focus'));
    await new Promise((r) => setTimeout(r, 0));
    expect(executeNow).toHaveBeenCalledTimes(1);
    expect(readGoogleOfflineQueue()).toHaveLength(0);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  token: vi.fn(),
  api: vi.fn(),
  direct: vi.fn(),
  offline: vi.fn((prev: unknown[]) => prev),
}));

// The executor is driven without React: useCallback just returns the function.
vi.mock('react', () => ({ useCallback: (fn: unknown) => fn }));
vi.mock('../services/googleCalendarAuth', () => ({ getOrRefreshCalendarAccessToken: m.token }));
vi.mock('../services/api/transport', () => ({ apiFetchJson: m.api, hasSameOriginBackend: () => true }));
vi.mock('../services/firebaseIdToken', () => ({ getFirebaseIdToken: async () => 'id-token' }));
vi.mock('../utils/appHelpers/misc', () => ({ extractEmojiPair: vi.fn() }));
vi.mock('../utils/appHelpers/googleActions', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveCalendarActionTargets: (a: unknown) => a,
}));
vi.mock('./googleWorkspaceDirect', () => ({ executeCalendarDirect: m.direct }));
vi.mock('./applyOfflineActionsHelper', () => ({ applyOfflineActionsToBlocks: m.offline }));
vi.mock('./useAlertSnoozeHandler', () => ({ cancelTargetAlarms: vi.fn() }));

import { useCalendarTaskExecutors, type UseCalendarTaskExecutorsParams } from './useCalendarTaskExecutors';
import { toastWriteError } from './googleWriteToken';
import { applyEventOverlap, getEventOverlap } from '../engines/rhythm/eventOverlapPrefs';

function setup() {
  const spies = {
    showToast: vi.fn(), setOfflineBlocks: vi.fn((fn: (p: unknown[]) => unknown) => fn([])),
    setCalendarEvents: vi.fn(), fetchCalendarEvents: vi.fn(async () => {}),
  };
  const p = {
    ...spies, activeTimeZone: 'Africa/Cairo', calendarEvents: [], firebaseUser: null,
    clientIdRef: { current: 'c' }, recentlyCreatedEventIdsRef: { current: new Set() }, acknowledgedBlockIdsRef: { current: new Set() },
    setCompletedOverrides: vi.fn(), setLastDeletedWorkspaceItem: vi.fn(), handleWorkspaceUnauthorized: vi.fn(),
    emitCrossDeviceSync: vi.fn(), appendChangelog: vi.fn(),
  } as unknown as UseCalendarTaskExecutorsParams;
  return { ...useCalendarTaskExecutors(p), spies };
}

const update = { operation: 'update' as const, eventId: 'g1', title: 'e', dateIso: '2026-12-04', startTime24: '11:00', durationMinutes: 30 };

describe('calendar writes with an expired Google token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.api.mockResolvedValue({ ok: true, status: 200, data: { results: [] } });
  });

  it('renews the token, then saves to Google', async () => {
    m.token.mockResolvedValue('renewed');
    const s = setup();
    await expect(s.executeCalendarActionsNow([update])).resolves.toMatchObject({ googleSynced: true });
    expect(m.api.mock.calls[0][1].headers.Authorization).toBe('Bearer renewed');
    expect(s.spies.setOfflineBlocks).not.toHaveBeenCalled();
  });

  it('executes silent timeline updates without a success toast or a second transport', async () => {
    m.token.mockResolvedValue('renewed');
    m.direct.mockResolvedValueOnce([{ operation: 'update', title: 'e', status: 'updated', id: 'g1' }]);
    const s = setup();
    await expect(s.executeCalendarActionsNow([update], { silent: true })).resolves.toMatchObject({ googleSynced: true });
    expect(m.direct).toHaveBeenCalledTimes(1);
    expect(m.api).not.toHaveBeenCalled();
    expect(s.spies.showToast).not.toHaveBeenCalled();
  });

  it('failed renewal shows an error and leaves the demo list and events untouched', async () => {
    m.token.mockResolvedValue(null);
    const s = setup();
    for (const action of [update, { operation: 'delete' as const, eventId: 'g1', title: 'e' }]) {
      const err = await s.executeCalendarActionsNow([action]).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(Error);
      toastWriteError(err, s.spies.showToast); // the caller must not toast a second time
    }
    expect(s.spies.showToast.mock.calls.map((c) => c[1])).toEqual(['error', 'error']);
    expect(s.spies.setOfflineBlocks).not.toHaveBeenCalled();
    expect(s.spies.setCalendarEvents).not.toHaveBeenCalled();
    expect(m.api).not.toHaveBeenCalled();
  });

  it('events that never reached Google still use the preview list', async () => {
    m.token.mockResolvedValue(null);
    const s = setup();
    await s.executeCalendarActionsNow([{ ...update, eventId: 'chat-1' }]);
    expect(s.spies.setOfflineBlocks).toHaveBeenCalledTimes(1);
  });

  it('persists allowOverlap on newly created Google events immediately', async () => {
    applyEventOverlap({});
    m.token.mockResolvedValue('renewed');
    m.api.mockResolvedValueOnce({
      ok: true, status: 200,
      data: { results: [{ operation: 'create', title: 'اجتماع', status: 'created', id: 'g_created_overlap' }] },
    });
    const s = setup();
    await s.executeCalendarActionsNow([{
      operation: 'create', title: 'اجتماع', dateIso: '2026-12-04', startTime24: '11:00', durationMinutes: 30, allowOverlap: true,
    }]);
    expect(getEventOverlap('g_created_overlap')).toBe(true);
  });
});

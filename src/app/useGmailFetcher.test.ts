import { afterEach, expect, it, vi } from 'vitest';
import { fetchGmailDigestDirectClient } from './gmailDirectClient';
import { useGmailAndWorkspace } from './useGmailFetcher';

const { setState } = vi.hoisted(() => ({ setState: vi.fn() }));

vi.mock('react', () => ({
  useState: (value: unknown) => [value, setState],
  useRef: (value: unknown) => ({ current: value }),
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void) => effect(),
}));
vi.mock('../services/googleCalendarAuth', () => ({ getCalendarAccessToken: () => 'token' }));
vi.mock('./useWorkspaceRefresh', () => ({ useWorkspaceRefresh: () => ({}) }));
vi.mock('../services/api/transport', () => ({ hasSameOriginBackend: () => false }));
vi.mock('../services/firebaseIdToken', () => ({ getFirebaseIdToken: vi.fn() }));
vi.mock('./gmailDirectClient', () => ({ fetchGmailDigestDirectClient: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('retries Gmail at 15s and 30s without ticking hook state', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { setTimeout, clearTimeout, setInterval, clearInterval });
  vi.stubGlobal('navigator', { onLine: true });
  const fetchDigest = vi.mocked(fetchGmailDigestDirectClient);
  fetchDigest.mockResolvedValue({ ok: false, status: 429, scannedCount: 0, digestItems: [] });
  const noop = () => {};
  const { fetchGmailDigest, clearGmailRetryTimers } = useGmailAndWorkspace({
    activeTimeZone: 'Africa/Cairo',
    gmailNeedsReauth: false,
    authUser: null,
    needsAuth: false,
    setLoadingGmail: noop,
    setGmailError: noop,
    setGmailNeedsReauth: noop,
    setGmailScannedCount: noop,
    setGmailDigest: noop,
    setAuthUser: noop,
    setNeedsAuth: noop,
    setGoogleLinkState: noop,
    onWorkspaceOnline: noop,
    setIsRefreshingWorkspaceToken: noop,
    handleWorkspaceUnauthorized: noop,
    fetchCalendarEvents: async () => {},
    showToast: noop,
  });

  await fetchGmailDigest();
  await vi.advanceTimersByTimeAsync(14_999);
  expect(fetchDigest).toHaveBeenCalledTimes(1);
  expect(setState).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(fetchDigest).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(29_999);
  expect(fetchDigest).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(fetchDigest).toHaveBeenCalledTimes(3);
  expect(setState).not.toHaveBeenCalled();

  clearGmailRetryTimers();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetchDigest).toHaveBeenCalledTimes(3);
});

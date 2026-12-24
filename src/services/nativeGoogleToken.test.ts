import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ popup: vi.fn(), redirect: vi.fn(), auth: { currentUser: null as { uid: string; email: string } | null, useDeviceLanguage: () => {} } }));
vi.mock('firebase/auth', () => ({
  signInWithPopup: m.popup, signInWithRedirect: m.redirect, getRedirectResult: vi.fn().mockResolvedValue(null), setPersistence: vi.fn(),
  indexedDBLocalPersistence: {}, browserLocalPersistence: {}, browserPopupRedirectResolver: {},
  GoogleAuthProvider: class { addScope() {} setCustomParameters() {} }, onAuthStateChanged: vi.fn(),
}));
vi.mock('../firebase/core', () => ({ auth: m.auth }));

type Win = { DayRhythmNative?: { requestGoogleAccessToken?: ReturnType<typeof vi.fn> }; __onNativeGoogleToken?: (json: string) => void };
const win = () => window as unknown as Win;
const answer = (token: string) => vi.fn((id: string) => win().__onNativeGoogleToken?.(JSON.stringify({ id, token })));

async function load(request?: ReturnType<typeof vi.fn>) {
  vi.resetModules();
  const mem = new Map<string, string>();
  const localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { localStorage, dispatchEvent: vi.fn(), ...(request ? { DayRhythmNative: { requestGoogleAccessToken: request } } : {}) });
  return { calendar: await import('./googleCalendarAuth'), native: await import('./nativeGoogleToken') };
}

describe('silent Google renewal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.stubGlobal('navigator', { onLine: true });
    m.auth.currentUser = { uid: 'u1', email: 'a@b.c' };
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('stores a fresh token from the phone account that signed in', async () => {
    const request = answer('fresh');
    const { calendar } = await load(request);
    await expect(calendar.getOrRefreshCalendarAccessToken()).resolves.toBe('fresh');
    expect(request).toHaveBeenCalledWith(expect.any(String), 'a@b.c');
    expect(calendar.getCalendarAccessToken()).toBe('fresh');
  });

  it('gives up quietly when Google wants the user, and does not ask again every minute', async () => {
    const request = answer('');
    const { calendar } = await load(request);
    await expect(calendar.getOrRefreshCalendarAccessToken()).resolves.toBeNull();
    await expect(calendar.getOrRefreshCalendarAccessToken()).resolves.toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    await calendar.getOrRefreshCalendarAccessToken();
    expect(request).toHaveBeenCalledTimes(2);
    expect(m.popup).not.toHaveBeenCalled();
    expect(m.redirect).not.toHaveBeenCalled();
  });

  it('never blocks start-up when the phone does not answer', async () => {
    const { calendar } = await load(vi.fn());
    const pending = calendar.getOrRefreshCalendarAccessToken();
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(pending).resolves.toBeNull();
  });

  it('shares one request, and ignores an answer meant for another', async () => {
    const request = vi.fn();
    const { native } = await load(request);
    const both = Promise.all([native.requestNativeGoogleToken('a@b.c'), native.requestNativeGoogleToken('a@b.c')]);
    win().__onNativeGoogleToken?.(JSON.stringify({ id: 'other', token: 'wrong' }));
    win().__onNativeGoogleToken?.(JSON.stringify({ id: request.mock.calls[0][0], token: 'right' }));
    expect((await both).map((t) => t?.accessToken)).toEqual(['right', 'right']);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('drops a token that arrives after the account changed', async () => {
    const request = vi.fn();
    const { calendar } = await load(request);
    const pending = calendar.refreshGoogleCalendarTokenSilently();
    m.auth.currentUser = { uid: 'u2', email: 'x@y.z' };
    win().__onNativeGoogleToken?.(JSON.stringify({ id: request.mock.calls[0][0], token: 'old-account' }));
    await expect(pending).resolves.toBeNull();
    expect(calendar.getCalendarAccessToken()).toBeNull();
  });

  it('skips silently in a browser', async () => {
    const { calendar, native } = await load();
    expect(native.canRenewSilently('u1')).toBe(false);
    await expect(calendar.getOrRefreshCalendarAccessToken()).resolves.toBeNull();
    expect(m.popup).not.toHaveBeenCalled();
  });
});

describe('renewal asked for by a save', () => {
  it('does not sit out the pause left by an earlier refusal', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    m.auth.currentUser = { uid: 'u1', email: 'a@b.c' };
    const request = answer('');
    const { calendar } = await load(request);
    await calendar.getOrRefreshCalendarAccessToken();
    request.mockImplementation((id: string) => win().__onNativeGoogleToken?.(JSON.stringify({ id, token: 'now' })));
    await expect(calendar.getOrRefreshCalendarAccessToken({ retryNow: true })).resolves.toBe('now');
    vi.unstubAllGlobals();
  });
});

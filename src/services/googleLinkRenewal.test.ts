import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}

const REFRESH_KEY = 'dayrhythm_google_refresh_v1';

async function load() {
  vi.resetModules();
  const access = await import('./googleOfflineAccess');
  const refresh = await import('./googleOfflineRefresh');
  return { access, refresh };
}

describe('google link renewal never nags', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memStorage());
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubEnv('VITE_GOOGLE_OAUTH_CLIENT_ID', 'cid');
    vi.stubEnv('VITE_GOOGLE_OAUTH_CLIENT_SECRET', 'sec');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('never linked + online -> quiet unlinked, not revoked', async () => {
    const { refresh } = await load();
    expect(await refresh.refreshAccessTokenSilently()).toBeNull();
    expect(refresh.linkStateAfterFailure()('online')).toBe('unlinked');
  });

  it('keeps a confirmed revoked state until relinked', async () => {
    const { refresh } = await load();
    await refresh.refreshAccessTokenSilently();
    expect(refresh.linkStateAfterFailure()('revoked')).toBe('revoked');
  });

  it('invalid_grant clears the link and is revoked; network error stays offline with the link kept', async () => {
    const { refresh } = await load();
    localStorage.setItem(REFRESH_KEY, JSON.stringify({ uid: 'u1', refreshToken: 'r', linkedAtMs: 1 }));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('net')));
    expect(await refresh.refreshAccessTokenSilently()).toBeNull();
    expect(refresh.linkStateAfterFailure()('online')).toBe('offline');
    expect(localStorage.getItem(REFRESH_KEY)).not.toBeNull();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) }));
    expect(await refresh.refreshAccessTokenSilently()).toBeNull();
    expect(refresh.linkStateAfterFailure()('online')).toBe('revoked');
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
  });

  it('offline device is offline, never revoked', async () => {
    const { refresh } = await load();
    vi.stubGlobal('navigator', { onLine: false });
    await refresh.refreshAccessTokenSilently();
    expect(refresh.linkStateAfterFailure()('online')).toBe('offline');
  });

  it('asks for consent only when this device has no refresh token', async () => {
    const { access } = await load();
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { origin: 'https://x.app', pathname: '/', assign } });
    await access.startPermanentLink({ uid: 'u1' });
    expect(new URL(assign.mock.calls[0][0]).searchParams.get('prompt')).toBe('consent');

    localStorage.setItem(REFRESH_KEY, JSON.stringify({ uid: 'u1', refreshToken: 'r', linkedAtMs: 1 }));
    await access.startPermanentLink({ uid: 'u1' });
    expect(new URL(assign.mock.calls[1][0]).searchParams.has('prompt')).toBe(false);
  });

  it('auto-start link runs once per device after first sign-in', async () => {
    vi.resetModules();
    const start = vi.fn().mockResolvedValue(undefined);
    vi.doMock('./googleOfflineAccess', () => ({
      hasPermanentLink: () => false,
      isPermanentLinkAvailable: () => true,
      startPermanentLink: start,
    }));
    const { startLinkOnceAfterSignIn } = await import('./googleLinkAutoStart');
    expect(await startLinkOnceAfterSignIn({ uid: 'u1', email: 'a@b.c' })).toBe(true);
    expect(await startLinkOnceAfterSignIn({ uid: 'u1', email: 'a@b.c' })).toBe(false);
    expect(start).toHaveBeenCalledTimes(1);
    vi.doUnmock('./googleOfflineAccess');
  });
});

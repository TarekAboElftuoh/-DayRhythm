import { beforeEach, describe, expect, it, vi } from 'vitest';

const popup = vi.fn();
const redirect = vi.fn();
vi.mock('firebase/auth', () => ({
  signInWithPopup: popup,
  signInWithRedirect: redirect,
  getRedirectResult: vi.fn().mockResolvedValue(null),
  setPersistence: vi.fn().mockResolvedValue(undefined),
  indexedDBLocalPersistence: {},
  browserLocalPersistence: {},
  browserPopupRedirectResolver: {},
  GoogleAuthProvider: class { addScope() {} setCustomParameters() {} static credentialFromResult() { return { accessToken: 'fresh' }; } },
  onAuthStateChanged: vi.fn(),
}));
vi.mock('../firebase/core', () => ({ auth: { currentUser: { uid: 'u1', email: 'a@b.c' }, useDeviceLanguage: () => {} } }));

describe('renew link', () => {
  beforeEach(() => {
    popup.mockClear();
    redirect.mockClear();
  });

  it('uses the popup credential even with obsolete build settings', async () => {
    vi.stubEnv('VITE_GOOGLE_OAUTH_CLIENT_SECRET', 'obsolete');
    try {
      const { signInWithGoogleCalendar, clearStoredAccessToken } = await import('./googleCalendarAuth');
      popup.mockResolvedValueOnce({ user: { uid: 'u1' } });
      expect((await signInWithGoogleCalendar())?.accessToken).toBe('fresh');
      clearStoredAccessToken();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('never opens a Firebase sign-in popup when silent renewal fails', async () => {
    const { refreshGoogleCalendarToken } = await import('./googleCalendarAuth');
    expect(await refreshGoogleCalendarToken()).toBeNull();
    expect(popup).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});

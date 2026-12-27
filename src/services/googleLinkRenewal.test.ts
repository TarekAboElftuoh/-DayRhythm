import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearLegacyGoogleCredentials } from './googleOfflineAccess';
import { linkStateAfterFailure } from './googleOfflineRefresh';

describe('Google link renewal', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('stays quiet online and preserves confirmed revocation', () => {
    vi.stubGlobal('navigator', { onLine: true });
    expect(linkStateAfterFailure()('online')).toBe('unlinked');
    expect(linkStateAfterFailure()('revoked')).toBe('revoked');
  });

  it('reports offline without requiring an exchange', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(linkStateAfterFailure()('online')).toBe('offline');
  });

  it('removes legacy credentials at sign-out without reading them', () => {
    const removeItem = vi.fn();
    vi.stubGlobal('localStorage', { removeItem });
    clearLegacyGoogleCredentials();
    expect(removeItem.mock.calls).toEqual([['dayrhythm_google_refresh_v1'], ['dayrhythm_google_pkce_v1']]);
  });
});

export interface FreshAccessToken {
  accessToken: string;
  expiresInSec: number;
}

export type GoogleLinkState = 'online' | 'offline' | 'revoked' | 'unlinked';

/** Clear credentials left by older installs on sign-out. */
export function clearLegacyGoogleCredentials(): void {
  try {
    localStorage.removeItem('dayrhythm_google_refresh_v1');
    localStorage.removeItem('dayrhythm_google_pkce_v1');
  } catch { /* Storage may be disabled. */ }
}

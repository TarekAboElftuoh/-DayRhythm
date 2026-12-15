import {
  clearPermanentLink,
  clientId,
  clientSecret,
  type FreshAccessToken,
  type GoogleLinkState,
  isPermanentLinkAvailable,
  postToken,
  readRefresh,
} from './googleOfflineAccess';

let inFlight: Promise<FreshAccessToken | null> | null = null;
let lastSilentRefreshOutcome: GoogleLinkState | null = null;

/** Outcome of the most recent silent refresh attempt (helps distinguish offline vs revoked). */
export function getLastSilentRefreshOutcome(): GoogleLinkState | null {
  return lastSilentRefreshOutcome;
}

/**
 * Gets a new access token from the stored refresh token, without any UI.
 * Returns null when offline, missing a link, or revoked (invalid_grant clears the link).
 */
export function refreshAccessTokenSilently(): Promise<FreshAccessToken | null> {
  if (inFlight) return inFlight;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    lastSilentRefreshOutcome = 'offline';
    return Promise.resolve(null);
  }
  const rec = readRefresh();
  if (!rec || !isPermanentLinkAvailable()) {
    lastSilentRefreshOutcome = 'unlinked';
    return Promise.resolve(null);
  }
  inFlight = postToken({
    grant_type: 'refresh_token',
    refresh_token: rec.refreshToken,
    client_id: clientId(),
    client_secret: clientSecret(),
  })
    .then((data) => {
      const accessToken = typeof data.access_token === 'string' ? data.access_token : '';
      if (!accessToken) {
        lastSilentRefreshOutcome = 'revoked';
        return null;
      }
      lastSilentRefreshOutcome = 'online';
      return { accessToken, expiresInSec: Number(data.expires_in) || 3600 };
    })
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      // Only confirmed invalid_grant revokes the link; network/offline/5xx keep it offline.
      if (code === 'invalid_grant') {
        clearPermanentLink();
        lastSilentRefreshOutcome = 'revoked';
      } else {
        lastSilentRefreshOutcome = 'offline';
      }
      return null;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/**
 * Next link state after a failed silent refresh. Offline stays offline; only a confirmed Google
 * rejection (or an already-revoked state) is revoked; never having linked is the quiet 'unlinked'.
 */
export function linkStateAfterFailure(): (prev: GoogleLinkState) => GoogleLinkState {
  return (prev) => {
    if ((typeof navigator !== 'undefined' && navigator.onLine === false) || lastSilentRefreshOutcome === 'offline') return 'offline';
    if (lastSilentRefreshOutcome === 'revoked' || prev === 'revoked') return 'revoked';
    return 'unlinked';
  };
}

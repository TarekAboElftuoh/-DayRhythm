import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  setPersistence,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import { auth } from '../firebase/core';
import { clearPermanentLink, hasPermanentLink, isPermanentLinkAvailable } from './googleOfflineAccess';
import { refreshAccessTokenSilently } from './googleOfflineRefresh';
import { requestNativeGoogleToken } from './nativeGoogleToken';
import { clearAuthHint, readAuthHint } from './authHint';
import {
  CALENDAR_SCOPES,
  CORE_CALENDAR_SCOPES,
  buildGoogleProvider,
  isTopLevelMobileOrWebView,
  formatAuthErrorAr,
  readStoredAccessToken,
  getCachedAccessToken,
  setCachedAccessToken,
  persistAccessToken,
  clearStoredAccessToken,
  markCalendarTokenExpired,
  getCalendarTokenExpiresAtMs,
  getCalendarTokenRemainingMs,
  isCalendarTokenExpiringSoon,
  getCalendarAccessToken,
} from './googleOAuthStorage';

export {
  CALENDAR_SCOPES,
  clearStoredAccessToken,
  markCalendarTokenExpired,
  getCalendarTokenExpiresAtMs,
  getCalendarTokenRemainingMs,
  isCalendarTokenExpiringSoon,
  getCalendarAccessToken,
};

auth.useDeviceLanguage();

let isSigningIn = false;
let redirectChecked = false;
let inFlightTokenRefresh: Promise<{ user: User; accessToken: string } | null> | null = null;

export function observeFirebaseUser(
  onUserChange: (user: User | null) => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    onUserChange(user);
  });
}

export function initCalendarAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onSignedOut?: () => void
) {
  if (!redirectChecked) {
    redirectChecked = true;
    void getRedirectResult(auth, browserPopupRedirectResolver)
      .then((redirectResult) => {
        if (!redirectResult) return;
        const credential = GoogleAuthProvider.credentialFromResult(redirectResult);
        const token = isPermanentLinkAvailable() ? '' : credential?.accessToken ?? '';
        if (token) {
          setCachedAccessToken(token);
          persistAccessToken(redirectResult.user.uid, token);
        }
        if (!redirectResult.user.isAnonymous) {
          onAuthSuccess?.(redirectResult.user, token);
        }
      })
      .catch(() => {
        // Ignore stale redirect errors on normal page load
      });
  }

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user && !user.isAnonymous) {
      // Keep Firebase Auth session permanently fresh in the background (works 100% offline too)
      void user.getIdToken(false).catch(() => {});

      let restoredToken = getCachedAccessToken() || readStoredAccessToken(user.uid) || '';
      // The phone account can take seconds to answer; the caller asks it in the background instead.
      if (!restoredToken && hasPermanentLink(user.uid)) {
        try {
          restoredToken = (await refreshGoogleCalendarTokenSilently()) || '';
        } catch {
          // ignore
        }
      }
      setCachedAccessToken(restoredToken || null);
      // CRITICAL: Never sign the user out just because the 60-min Google Calendar OAuth token expired or device is offline!
      onAuthSuccess?.(user, restoredToken);
    } else if (!isSigningIn) {
      clearStoredAccessToken();
      onSignedOut?.();
    }
  });
}

export async function signInWithGoogleCalendar(options?: {
  forceAccountChooser?: boolean;
}): Promise<{
  user: User;
  accessToken: string;
} | null> {
  if (isSigningIn) return null;

  try {
    isSigningIn = true;
    await setPersistence(auth, indexedDBLocalPersistence).catch(() =>
      setPersistence(auth, browserLocalPersistence).catch(() => {})
    );

    const existingEmail = options?.forceAccountChooser
      ? null
      : (auth.currentUser?.email ?? readAuthHint()?.email ?? null);
    // Basic profile only when the permanent link can supply Workspace scopes once per device.
    const basicOnly = isPermanentLinkAvailable();
    const fullProvider = buildGoogleProvider(basicOnly ? [] : CALENDAR_SCOPES, existingEmail);

    try {
      const result = await signInWithPopup(auth, fullProvider, browserPopupRedirectResolver);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = basicOnly ? '' : credential?.accessToken ?? '';
      if (token) {
        setCachedAccessToken(token);
        persistAccessToken(result.user.uid, token);
      }
      return { user: result.user, accessToken: token };
    } catch (primaryErr: unknown) {
      const code =
        typeof primaryErr === 'object' && primaryErr !== null && 'code' in primaryErr
          ? String((primaryErr as { code?: string }).code ?? '')
          : '';

      if (
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/internal-error' ||
          code === 'auth/web-storage-unsupported') &&
        isTopLevelMobileOrWebView()
      ) {
        await signInWithRedirect(auth, fullProvider, browserPopupRedirectResolver);
        return null;
      }

      if (!basicOnly && (code === 'auth/invalid-credential' || code === 'auth/internal-error')) {
        const coreProvider = buildGoogleProvider(CORE_CALENDAR_SCOPES, existingEmail);
        const retryResult = await signInWithPopup(auth, coreProvider, browserPopupRedirectResolver);
        const retryCred = GoogleAuthProvider.credentialFromResult(retryResult);
        const token = retryCred?.accessToken ?? '';
        if (token) {
          setCachedAccessToken(token);
          persistAccessToken(retryResult.user.uid, token);
        }
        return { user: retryResult.user, accessToken: token };
      }

      throw new Error(formatAuthErrorAr(primaryErr));
    }
  } finally {
    isSigningIn = false;
  }
}

/**
 * Deduped 1-tap Workspace OAuth token renewal using the active user's email as login_hint
 * (skips the Google account chooser while preserving the Firebase Auth & Firestore session).
 */
export async function refreshGoogleCalendarToken(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  if (inFlightTokenRefresh) {
    return inFlightTokenRefresh;
  }
  inFlightTokenRefresh = (async () => {
    // Renew silently from the device's refresh token. Never opens a sign-in popup.
    const silent = await refreshGoogleCalendarTokenSilently();
    return silent && auth.currentUser ? { user: auth.currentUser, accessToken: silent } : null;
  })().finally(() => {
    inFlightTokenRefresh = null;
  });
  return inFlightTokenRefresh;
}

/** Stores an access token obtained outside Firebase (permanent-link exchange or silent refresh). */
export function applyFreshAccessToken(uid: string, token: string, expiresInSec = 3600): void {
  setCachedAccessToken(token);
  persistAccessToken(uid, token, expiresInSec);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('dayrhythm:google-token-refreshed'));
}

/**
 * Renews the Google access token with no UI: from the refresh token if there is one, else from the phone's
 * own Google account. null elsewhere: browsers only renew after a tap, so the web app waits quietly.
 */
export async function refreshGoogleCalendarTokenSilently(options?: { retryNow?: boolean }): Promise<string | null> {
  const user = auth.currentUser;
  const uid = user?.uid;
  if (!uid) return null;
  const fresh = (hasPermanentLink(uid) ? await refreshAccessTokenSilently() : null) ?? (await requestNativeGoogleToken(user.email, options));
  // Signed out or switched account meanwhile: this token belongs to someone else.
  if (!fresh || auth.currentUser?.uid !== uid) return null;
  applyFreshAccessToken(uid, fresh.accessToken, fresh.expiresInSec);
  return fresh.accessToken;
}

/** `retryNow`: the user is saving, so ask the phone again even if it refused a moment ago. */
export async function getOrRefreshCalendarAccessToken(options?: { retryNow?: boolean }): Promise<string | null> {
  const existing = getCalendarAccessToken();
  if (existing) return existing;
  try {
    return await refreshGoogleCalendarTokenSilently(options);
  } catch {
    return null;
  }
}

export async function signOutGoogleCalendar(): Promise<void> {
  clearStoredAccessToken();
  clearPermanentLink();
  clearAuthHint();
  await auth.signOut();
}

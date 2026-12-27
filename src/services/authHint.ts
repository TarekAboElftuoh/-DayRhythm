/**
 * Synchronous "who was signed in on this device" hint. Lets the shell open in the signed-in state
 * on frame 1 while Firebase restores the session (that restore waits on the network).
 * Written on a confirmed user; cleared only on explicit sign-out or a Firebase-confirmed null.
 */
export const AUTH_HINT_STORAGE_KEY = 'dayrhythm_auth_hint_v1';

export interface AuthHint {
  uid: string;
  email: string;
}

export type AuthStatus = 'restoring' | 'signedIn' | 'signedOut';

export function readAuthHint(): AuthHint | null {
  try {
    const raw = localStorage.getItem(AUTH_HINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthHint>;
    if (typeof parsed.uid !== 'string' || !parsed.uid) return null;
    return { uid: parsed.uid, email: typeof parsed.email === 'string' ? parsed.email : '' };
  } catch {
    return null;
  }
}

export function writeAuthHint(user: { uid: string; email?: string | null }): void {
  try {
    const prev = readAuthHint();
    const email = user.email ?? '';
    if (prev && prev.uid === user.uid && prev.email === email) return;
    localStorage.setItem(AUTH_HINT_STORAGE_KEY, JSON.stringify({ uid: user.uid, email }));
  } catch {
    // ignore storage errors
  }
}

export function clearAuthHint(): void {
  try {
    localStorage.removeItem(AUTH_HINT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/** restoring = a hint exists but Firebase has not confirmed yet; the sign-in button stays hidden. */
export function deriveAuthStatus(needsAuth: boolean, hasUser: boolean): AuthStatus {
  if (needsAuth) return 'signedOut';
  return hasUser ? 'signedIn' : 'restoring';
}

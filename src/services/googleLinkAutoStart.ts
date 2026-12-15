import { hasPermanentLink, isPermanentLinkAvailable, startPermanentLink } from './googleOfflineAccess';

const AUTOSTART_STORAGE_KEY = 'dayrhythm_link_autostart_v1';

/**
 * Right after a first sign-in, sends the user once to Google's Workspace consent (the permanent
 * link). Never repeats for the same account on this device; later renewals are silent.
 */
export async function startLinkOnceAfterSignIn(user: { uid: string; email?: string | null }): Promise<boolean> {
  if (!isPermanentLinkAvailable() || hasPermanentLink(user.uid)) return false;
  try {
    if (localStorage.getItem(AUTOSTART_STORAGE_KEY) === user.uid) return false;
    localStorage.setItem(AUTOSTART_STORAGE_KEY, user.uid);
  } catch {
    return false;
  }
  await startPermanentLink({ uid: user.uid, loginHint: user.email });
  return true;
}

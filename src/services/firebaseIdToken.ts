import { auth } from '../firebase/core';

// Firebase ID token for the backend routes that also carry a Google OAuth token.
// Returns null when there is no signed-in Firebase user, so callers fall back to direct Google calls.
export async function getFirebaseIdToken(): Promise<string | null> {
  try {
    return (await auth.currentUser?.getIdToken()) || null;
  } catch {
    return null;
  }
}

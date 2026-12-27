import { useEffect } from 'react';
import type { User } from 'firebase/auth';
import { auth, firebaseConfig, getNativeCloudAuthPayload } from '../firebase/core';
import { getAndroidBridge, getWindowsWebView, type AndroidNativeBridge } from '../services/nativeBridgeTypes';

/**
 * Keeps the Android service signed in as `uid`. The returned cleanup tells it when that account left, by sign-out
 * or a direct switch. It must stay synchronous: cleanups run before the next account's alarms and widgets are
 * pushed, so the native wipe never erases the new data.
 */
export function startNativeAccountAuth(native: Pick<AndroidNativeBridge, 'setCloudAuth'>, uid: string): () => void {
  let closed = false;
  const pushNativeAuthSnapshot = async () => {
    if (closed || auth.currentUser?.uid !== uid) return;
    let idToken: string | undefined;
    try {
      idToken = await auth.currentUser?.getIdToken();
    } catch {
      // ignore token error
    }
    if (closed || auth.currentUser?.uid !== uid) return;
    const rawPayload = getNativeCloudAuthPayload();
    let payloadObj: Record<string, unknown> = {};
    if (rawPayload) {
      try {
        payloadObj = JSON.parse(rawPayload);
      } catch {}
    } else {
      payloadObj = {
        apiKey: firebaseConfig.apiKey,
        projectId: firebaseConfig.projectId,
        databaseId:
          (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
          'ai-studio-dayrhythm-1f2dd321-5d9e-4566-bb4c-87a3962fa6f7',
        uid,
      };
    }
    if (idToken) payloadObj.idToken = idToken;
    try {
      native.setCloudAuth?.(JSON.stringify(payloadObj));
    } catch {
      // older APK without this bridge method
    }
  };
  void pushNativeAuthSnapshot();
  const unsubToken = auth.onIdTokenChanged(() => {
    void pushNativeAuthSnapshot();
  });
  return () => {
    closed = true;
    unsubToken();
    if (auth.currentUser?.uid === uid) return; // unmount only: still the same account
    try { native.setCloudAuth?.('{}'); } catch { /* older bridge */ }
  };
}

/** Gives the Windows host each new ID token for its background socket. The host keeps it in memory only. */
export function startWindowsSpircToken(post: (message: string) => void, uid: string): () => void {
  let closed = false;
  const push = async () => {
    const user = auth.currentUser;
    if (user?.uid !== uid) return;
    const idToken = await user.getIdToken().catch(() => '');
    if (!closed && idToken && auth.currentUser?.uid === uid) post(JSON.stringify({ type: 'sync-uid', uid, idToken }));
  };
  void push();
  const unsubscribe = auth.onIdTokenChanged(() => void push());
  return () => {
    closed = true;
    unsubscribe();
  };
}

export function useNativeAccountAuth(firebaseUser: User | null): void {
  const uid = firebaseUser && !firebaseUser.isAnonymous ? firebaseUser.uid : '';
  useEffect(() => {
    const windowsHost = getWindowsWebView();
    const postToWindows = (message: string) => {
      try {
        windowsHost?.postMessage?.(message);
      } catch {
        // ignore WebView2 postMessage errors
      }
    };
    postToWindows(JSON.stringify({ type: 'sync-uid', uid }));
    if (windowsHost && uid) return startWindowsSpircToken(postToWindows, uid);
    const native = getAndroidBridge();
    if (!native?.setCloudAuth || !uid) return;
    return startNativeAccountAuth(native, uid);
  }, [uid]);
}

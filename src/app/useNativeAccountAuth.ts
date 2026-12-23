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

export function useNativeAccountAuth(firebaseUser: User | null): void {
  const uid = firebaseUser && !firebaseUser.isAnonymous ? firebaseUser.uid : '';
  useEffect(() => {
    try {
      getWindowsWebView()?.postMessage?.(JSON.stringify({ type: 'sync-uid', uid }));
    } catch {
      // ignore WebView2 postMessage errors
    }
    const native = getAndroidBridge();
    if (!native?.setCloudAuth || !uid) return;
    return startNativeAccountAuth(native, uid);
  }, [uid]);
}

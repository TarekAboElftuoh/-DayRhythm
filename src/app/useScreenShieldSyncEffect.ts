import { useEffect, useRef, useState } from 'react';
import { getAndroidBridge, getWindowsWebView } from '../services/nativeBridgeTypes';
import type { ScreenShieldSyncPayload } from '../engines/screenShieldEngine';
import { useScreenShield } from '../hooks/useScreenShield';

let pushed: ScreenShieldSyncPayload | null = null;

/** The schedule native holds. A status request re-sends this one, so it can never overwrite the real nights. */
export const lastScreenShieldPayload = (): ScreenShieldSyncPayload | null => pushed;

export function pushScreenShieldToNative(
  payload: ScreenShieldSyncPayload,
  lastPushedJsonRef?: { current: string }
): boolean {
  const androidBridge = getAndroidBridge();
  const winBridge = getWindowsWebView();
  if (!androidBridge?.syncScreenShield && !winBridge?.postMessage) return false;

  const payloadJson = JSON.stringify(payload);
  if (lastPushedJsonRef && lastPushedJsonRef.current === payloadJson) return false;
  if (lastPushedJsonRef) lastPushedJsonRef.current = payloadJson;
  pushed = payload;

  try {
    androidBridge?.syncScreenShield?.(payloadJson);
  } catch {
    // ignore Android bridge errors
  }

  try {
    winBridge?.postMessage?.(JSON.stringify({ type: 'screenShieldSync', payload }));
  } catch {
    // ignore Windows WebView2 postMessage errors
  }

  return true;
}

export function useScreenShieldSyncEffect(params: {
  bedtimeMin: number;
  wakeMin: number;
  activeTimeZone: string;
  nowTickMin: number;
  nights?: ReadonlyArray<readonly [number, number]>;
}): void {
  const { payload } = useScreenShield({
    bedtimeMin: params.bedtimeMin,
    wakeMin: params.wakeMin,
    timeZone: params.activeTimeZone,
    nowTickMin: params.nowTickMin,
    nights: params.nights,
  });
  const lastPushedJsonRef = useRef('');
  const [resumeEpoch, setResumeEpoch] = useState(0);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      lastPushedJsonRef.current = '';
      setResumeEpoch((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    void resumeEpoch;
    pushScreenShieldToNative(payload, lastPushedJsonRef);
  }, [payload, resumeEpoch]);
}

import { useEffect, useRef } from 'react';
import { getDesktopVolume } from '../../engines/audio/tones';
import type { FocusSession, PhoneBatteryTelemetry } from '../../types/dayrhythm';
import type { CapsulePrefs, CapsuleTrackInfo, WebView2Bridge } from './types';
import { buildWindowsCapsuleStatePayload } from './capsuleStatePayload';

interface UseNativeWindowsCapsuleArgs {
  isNativeWindowsExe: boolean;
  webviewBridge?: WebView2Bridge;
  nextEmoji: string;
  nextTitle: string;
  statusLabel: string;
  sourceKind: 'calendar' | 'task' | 'water' | 'medication' | 'habit' | 'none';
  countdownText: string;
  isNow: boolean;
  isUrgent: boolean;
  targetEpochMs: number;
  durationSeconds: number;
  calendarTrack?: CapsuleTrackInfo | null;
  taskTrack?: CapsuleTrackInfo | null;
  showPhoneChargingBadge: boolean;
  phoneBattery?: PhoneBatteryTelemetry | null;
  prefs: CapsulePrefs;
  upcomingQueue: CapsuleTrackInfo[];
  focusSession?: FocusSession | null;
}

export function useNativeWindowsCapsule({
  isNativeWindowsExe,
  webviewBridge,
  nextEmoji,
  nextTitle,
  statusLabel,
  sourceKind,
  countdownText,
  isNow,
  isUrgent,
  targetEpochMs,
  durationSeconds,
  calendarTrack,
  taskTrack,
  showPhoneChargingBadge,
  phoneBattery,
  prefs,
  upcomingQueue,
  focusSession,
}: UseNativeWindowsCapsuleArgs): void {
  const lastPostedCapsuleJsonRef = useRef<string>('');

  useEffect(() => {
    if (!isNativeWindowsExe || !webviewBridge?.postMessage) return;
    try {
      const payload = buildWindowsCapsuleStatePayload({
        nextEmoji,
        nextTitle,
        statusLabel,
        sourceKind,
        countdownText,
        isNow,
        isUrgent,
        targetEpochMs,
        durationSeconds,
        calendarTrack,
        taskTrack,
        showPhoneChargingBadge,
        phoneBattery,
        prefs,
        upcomingQueue,
        focusSession,
        desktopVolume: getDesktopVolume(),
        nowMs: Date.now(),
      });
      const payloadJson = JSON.stringify(payload);
      if (lastPostedCapsuleJsonRef.current === payloadJson) return;
      lastPostedCapsuleJsonRef.current = payloadJson;
      webviewBridge.postMessage(payloadJson);
    } catch {
      // ignore WebView2 postMessage issues
    }
  }, [
    isNativeWindowsExe,
    webviewBridge,
    nextEmoji,
    nextTitle,
    statusLabel,
    sourceKind,
    countdownText,
    isNow,
    isUrgent,
    targetEpochMs,
    durationSeconds,
    calendarTrack,
    taskTrack,
    showPhoneChargingBadge,
    phoneBattery,
    prefs.orientation,
    prefs.size,
    prefs.soundKey,
    upcomingQueue,
    focusSession,
  ]);
}

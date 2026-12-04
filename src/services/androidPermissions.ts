/**
 * Real Android System Permissions Service.
 * Communicates directly with native/android-webkit via window.DayRhythmNative.
 */

import { getAndroidBridge, type AndroidNativeBridge } from './nativeBridgeTypes';

export interface AndroidPermissionsStatus {
  notifications: boolean;
  exactAlarm: boolean;
  batteryOptimization: boolean;
  fullScreenIntent: boolean;
  dndPolicy: boolean;
  location: boolean;
  promotedAlerts?: boolean;
  sdkInt?: number;
}

function getNativeBridge(): AndroidNativeBridge | null {
  return getAndroidBridge() || null;
}

export function isAndroidNative(): boolean {
  return Boolean(getNativeBridge());
}

export function getAndroidPermissionsStatus(): AndroidPermissionsStatus | null {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.getPermissionsStatusJson !== 'function') {
    return null;
  }
  try {
    const raw = bridge.getPermissionsStatusJson();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AndroidPermissionsStatus>;
    return {
      notifications: Boolean(parsed.notifications),
      exactAlarm: Boolean(parsed.exactAlarm),
      batteryOptimization: Boolean(parsed.batteryOptimization),
      fullScreenIntent: Boolean(parsed.fullScreenIntent),
      dndPolicy: Boolean(parsed.dndPolicy),
      location: Boolean(parsed.location),
      promotedAlerts:
        typeof parsed.promotedAlerts === 'boolean'
          ? parsed.promotedAlerts
          : Boolean(parsed.notifications),
      sdkInt: typeof parsed.sdkInt === 'number' ? parsed.sdkInt : undefined,
    };
  } catch {
    return null;
  }
}

export function requestEssentialAndroidPermissions(): void {
  getNativeBridge()?.requestEssentialPermissions?.();
}

export function openExactAlarmSettings(): void {
  getNativeBridge()?.openExactAlarmSettings?.();
}

export function openBatteryOptimizationSettings(): void {
  getNativeBridge()?.openBatteryOptimizationSettings?.();
}

export function openFullScreenIntentSettings(): void {
  getNativeBridge()?.openFullScreenIntentSettings?.();
}

export function openDndSettings(): void {
  getNativeBridge()?.openDndSettings?.();
}

export function openLiveAlertSettings(): void {
  getNativeBridge()?.openLiveAlertSettings?.();
}

export function openAppSystemSettings(): void {
  getNativeBridge()?.openAppSystemSettings?.();
}

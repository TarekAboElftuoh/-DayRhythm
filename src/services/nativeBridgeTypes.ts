/**
 * Single source-of-truth contract for the native Android (WebKit) and Windows (WebView2)
 * bridges attached to `window`.
 */

export type NativeHapticKind = 'tick' | 'click' | 'heavy' | 'thud';

export interface NativeBatterySnapshot {
  levelPct?: number;
  charging?: boolean;
  chargeTimeRemainingMin?: number;
  deviceLabel?: string;
  chargeLimitPct?: number;
  temperatureC?: number;
  fastCharging?: boolean;
  thermalGuard?: boolean;
  updatedAtMs?: number;
}

export interface AndroidNativeBridge {
  triggerNativeAlarm?: (
    title: string,
    body: string,
    kind: string,
    continuous: boolean,
    snoozeMinutes: number
  ) => void;
  triggerNativeAlarmEx?: (payloadJson: string) => void;
  setRingPrefs?: (kind: string, repeats: number, gapSec: number) => void;
  dismissActiveAlerts?: () => void;
  dismissAlertByKey?: (ref: string) => void;
  stopNativeAlarmSound?: () => void;
  dismissAlarm?: () => void;
  scheduleExactAlarms?: (alarmsJson: string) => void;
  scheduleFocusAlarm?: (triggerAtMs: string, title: string, body: string, snoozeMinutes: number) => void;
  cancelFocusAlarm?: () => void;
  consumePendingNativeActions?: () => string;
  getBatterySnapshotJson?: () => string;
  getRingerModeSnapshotJson?: () => string;
  setChargeLimit?: (limitPct: number, enabled: boolean) => void;
  setCloudAuth?: (json: string) => void;
  setThemeChrome?: (sun: boolean) => void;
  setHighRefreshHint?: (enabled: boolean) => void;
  syncScreenShield?: (payloadJson: string) => void;
  getScreenShieldStatus?: () => string;
  checkForUpdates?: () => void;
  updateLiveStatus?: (payloadJson: string) => void;
  updateCapsule?: (emoji: string, title: string, countdown: string, sourceLabel: string) => void;
  startVoiceInput?: (lang: string) => void;
  triggerHaptic?: (type: NativeHapticKind) => void;
  hapticTick?: () => void;
  getPermissionsStatusJson?: () => string;
  requestEssentialPermissions?: () => void;
  openExactAlarmSettings?: () => void;
  openBatteryOptimizationSettings?: () => void;
  openFullScreenIntentSettings?: () => void;
  openDndSettings?: () => void;
  openLiveAlertSettings?: () => void;
  openAppSystemSettings?: () => void;
  sqliteUpsert?: (
    id: string,
    kind: number,
    seq: number,
    cid: string,
    ts: number,
    del: boolean,
    json: string
  ) => boolean;
  sqliteLoadAll?: () => string;
  requestPreciseLocation?: () => void;
  reverseGeocodeNative?: (lat: number, lng: number) => void;
  syncWidgetSnapshot?: (json: string) => void;
  consumePendingWidgetActions?: () => string;
  ackWidgetAction?: (actionId: string) => void;
  requestPinWidget?: (kind: string, taskId?: string) => void;
}

export interface WindowsWebViewBridge {
  postMessage?: (message: string) => void;
  addEventListener?: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
  removeEventListener?: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
}

export interface DayRhythmBridgeWindow extends Window {
  DayRhythmNative?: AndroidNativeBridge;
  DayRhythmAndroid?: AndroidNativeBridge;
  __dayRhythmNativeBattery?: NativeBatterySnapshot;
  __onNativeLocationResult?: (json: string) => void;
  __onNativeGeocodeResult?: (json: string) => void;
  chrome?: {
    webview?: WindowsWebViewBridge;
  };
}

export function getBridgeWindow(): DayRhythmBridgeWindow | undefined {
  return typeof window === 'undefined' ? undefined : (window as DayRhythmBridgeWindow);
}

export function getAndroidBridge(): AndroidNativeBridge | undefined {
  const win = getBridgeWindow();
  return win?.DayRhythmNative ?? win?.DayRhythmAndroid;
}

export function getWindowsWebView(): WindowsWebViewBridge | undefined {
  return getBridgeWindow()?.chrome?.webview;
}

export function getNativeBatterySnapshotRaw(): NativeBatterySnapshot | undefined {
  return getBridgeWindow()?.__dayRhythmNativeBattery;
}

export function setHighRefreshHint(enabled: boolean): void {
  try {
    getAndroidBridge()?.setHighRefreshHint?.(enabled);
  } catch {
    // non-Android or unsupported WebView
  }
}

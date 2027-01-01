/**
 * Single source-of-truth contract for the native Android (WebKit) and Windows (WebView2)
 * bridges attached to `window`.
 */

import type { SoundFamily } from '../engines/audio/soundRegistry';
import type { FocusSession, HabitWidgetState, MedicationDoseFollowUp } from '../types/rhythm/waveOne';
import type { DarkRoomAdaptationConfig, ScreenShieldCapability } from '../types/rhythm/waveTwo';

export * from '../types/rhythm/waveTwo';

export type NativeFocusActionKind = 'focus_pause' | 'focus_resume' | 'focus_extend_5' | 'focus_complete' | 'focus_toggle';

export interface NativeFocusAction {
  action: NativeFocusActionKind; actionId: string; sessionId: string; timestampMs?: number;
}

/** Focus fields for the JSON passed to AndroidNativeBridge.updateLiveStatus. */
export interface AndroidLiveStatusFocusFields {
  focusSession?: FocusSession | null;
}

/** Focus fields for the Windows WebView2 message. */
export interface WindowsCapsuleFocusFields {
  type: 'capsule-state';
  focusSession?: FocusSession | null;
  shimmerEnabled?: boolean;
}

/** Frozen Windows host preference event & message contracts. */
export const WIN_PREFS_EVENT = 'dayrhythm:win-prefs' as const;
export type WindowsWinPrefKey = 'capsuleShimmer' | 'capsuleVisible' | 'secondaryAlerts';
export interface WindowsSetWinPrefMessage { type: 'set-win-pref'; key: WindowsWinPrefKey; enabled: boolean; }
export interface WindowsWinPrefsDetail {
  autoLaunch?: boolean;
  capsuleVisible?: boolean;
  capsuleShimmer?: boolean;
  secondaryAlerts?: boolean;
}

/** Shared medication fields for Android alarm JSON and the Windows `native-alert` message. */
export interface NativeMedicationSafetyFields {
  /** Occurrence-specific epoch ms calculated by the app. */
  earliestSafeDoseAtMs?: number;
  minimumDoseIntervalMinutes?: number;
  remainingDoses?: number;
  doseFollowUp?: MedicationDoseFollowUp | null;
}

export interface NativeMedicationTakenActionFields {
  occurrenceKey: string;
  /** Capture when the user taps Done. */
  tappedAtMs: number;
  /**
   * Earliest safe epoch ms (`1B2`). Locked early-tap rule: when `earliestSafeDoseAtMs > 0`
   * and `tappedAtMs < earliestSafeDoseAtMs`, MUST NOT silently log — route to confirmation.
   * When absent or `<= 0`, log immediately with `tappedAtMs`.
   */
  earliestSafeDoseAtMs?: number | null;
}

/** Event fired when a queued `med_confirm` tap precedes `earliestSafeDoseAtMs`. */
export const MED_EARLY_CONFIRM_EVENT = 'dayrhythm:med-early-confirm' as const;

/** Exact launch routes for Android `MainActivity` (`?action=` & `dayrhythm:widget-action`) and shortcuts. */
export const NATIVE_LAUNCH_ROUTES = [
  'water', 'focus', 'next_dose', 'chat', 'voice', 'add_task', 'open_habits', 'open_schedule',
] as const;

export const NATIVE_LAUNCH_TASK_PREFIX = 'open_task:' as const;
export type NativeStaticLaunchRoute = (typeof NATIVE_LAUNCH_ROUTES)[number];
export type NativeLaunchRoute = NativeStaticLaunchRoute | `${typeof NATIVE_LAUNCH_TASK_PREFIX}${string}`;

export interface NativeWidgetHabitFields {
  state?: HabitWidgetState;
}

export type NativeHapticKind = 'tick' | 'click' | 'heavy' | 'thud';

/** Alarm families used by Alert Slider Vibrate policy (`fajr` is the Fajr-specific prayer key). */
export type AlarmFamily = SoundFamily | 'fajr';

/** Default families that still sound when the Alert Slider is in Vibrate mode (empty = vibrate-only). */
export const DEFAULT_VIBRATE_SOUND_FAMILIES: readonly AlarmFamily[] = [];

export interface NativeBatterySnapshot {
  levelPct?: number;
  charging?: boolean;
  chargeTimeRemainingMin?: number;
  currentMa?: number;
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
  snoozeAlert?: (payloadJson: string) => void; cancelSnoozedAlert?: (ref: string) => void;
  stopNativeAlarmSound?: () => void;
  dismissAlarm?: () => void;
  scheduleExactAlarms?: (alarmsJson: string) => void;
  /** Repeating dose rules (`buildNativeMedRules`); missing on older APKs. */
  syncMedicationRules?: (rulesJson: string) => void;
  scheduleFocusAlarm?: (triggerAtMs: string, title: string, body: string, snoozeMinutes: number) => void;
  cancelFocusAlarm?: () => void;
  consumePendingNativeActions?: () => string;
  getBatterySnapshotJson?: () => string;
  setChargeLimit?: (limitPct: number, enabled: boolean) => void;
  setCloudAuth?: (json: string) => void;
  setThemeChrome?: (sun: boolean) => void;
  setHighRefreshHint?: (enabled: boolean) => void;
  syncScreenShield?: (payloadJson: string) => void;
  getScreenShieldStatus?: () => string;
  snoozeScreenShield?: (minutes: number) => void;
  setBackRootState?: (atRoot: boolean) => void;
  setVibrateSoundFamilies?: (familiesJson: string) => void;
  openWriteSettings?: () => void;
  openOverlaySettings?: () => void;
  checkForUpdates?: () => void;
  updateLiveStatus?: (payloadJson: string) => void;
  updateCapsule?: (emoji: string, title: string, countdown: string, sourceLabel: string) => void;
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
  /** Returns `true` when the write is queued on the native SQLite executor. */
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
  /** Silent only. Answers through `__onNativeGoogleToken` with `{ id, token }`; an empty token means no. */
  requestGoogleAccessToken?: (id: string, email: string) => void;
  reverseGeocodeNative?: (lat: number, lng: number) => void;
  syncWidgetSnapshot?: (json: string) => void;
  consumePendingWidgetActions?: () => string;
  ackWidgetAction?: (actionId: string) => void;
  requestPinWidget?: (kind: string, taskId?: string) => void;
  getQuickOverlayPayload?: () => string;
  getScreenShieldCapability?: () => string;
  setDarkRoomAdaptation?: (json: string) => void;
}

export interface AndroidScreenShieldStatus {
  capability?: ScreenShieldCapability;
  darkRoom?: DarkRoomAdaptationConfig;
  activeStage: number;
  ambientLux?: number;
}

export interface WindowsScreenShieldStatus {
  type: 'screenShieldStatus';
  hdrBypassed: boolean;
  brightnessMethod: 'hardware' | 'software' | 'none' | string;
  activeStage: number;
}

export interface WindowsWebViewBridge {
  postMessage?: (message: string) => void;
  addEventListener?: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
  removeEventListener?: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
}

export interface DayRhythmBridgeWindow extends Window {
  DayRhythmNative?: AndroidNativeBridge;
  __dayRhythmNativeBattery?: NativeBatterySnapshot;
  __onNativeLocationResult?: (json: string) => void;
  __onNativeGeocodeResult?: (json: string) => void;
  __onNativeGoogleToken?: (json: string) => void;
  chrome?: {
    webview?: WindowsWebViewBridge;
  };
}

export function getBridgeWindow(): DayRhythmBridgeWindow | undefined {
  return typeof window === 'undefined' ? undefined : (window as DayRhythmBridgeWindow);
}

export function getAndroidBridge(): AndroidNativeBridge | undefined {
  return getBridgeWindow()?.DayRhythmNative;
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

export function setBackRootState(atRoot: boolean): void {
  try {
    getAndroidBridge()?.setBackRootState?.(atRoot);
  } catch {
    // non-Android or unsupported WebView
  }
}

export function setVibrateSoundFamilies(families: readonly AlarmFamily[]): void {
  try {
    getAndroidBridge()?.setVibrateSoundFamilies?.(JSON.stringify(families));
  } catch {
    // non-Android or unsupported WebView
  }
}

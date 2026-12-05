import { DEVICE_ID_STORAGE_KEY, type NativeBatteryReading } from '../types/appTypes';
import {
  getAndroidBridge,
  getNativeBatterySnapshotRaw,
  getWindowsWebView,
} from '../services/nativeBridgeTypes';

let cachedDeviceId: string | null = null;

/** Stable per-device id used to tag cross-device sync packets (resolved once per app run). */
export function resolveMyDeviceId(): string {
  if (cachedDeviceId !== null) return cachedDeviceId;
  cachedDeviceId = detectDeviceId();
  return cachedDeviceId;
}

function detectDeviceId(): string {
  if (typeof window === 'undefined') return 'device_unknown';
  if (getAndroidBridge()) {
    return 'device_mobile_native'; // must equal CloudSignalClient.CLIENT_ID
  }
  if (getWindowsWebView()?.postMessage) {
    return 'device_pc';
  }
  try {
    const stored = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (stored) return stored;
    const gen = `device_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, gen);
    return gen;
  } catch {
    return 'device_web';
  }
}

/**
 * Closes only the native card / notification named by `ref` (occurrenceKey, else alert id).
 * Returns false when an older Android shell cannot close by key.
 */
export function closeNativeCard(ref: string): boolean {
  try {
    getWindowsWebView()?.postMessage?.(JSON.stringify({ type: 'stop-alert', ref }));
  } catch {
    // ignore WebView2 postMessage errors
  }
  try {
    const androidBridge = getAndroidBridge();
    if (!androidBridge) return true;
    if (ref === 'charge') {
      const port = window.DayRhythmQuickActions;
      if (!port) return false;
      port.postMessage(JSON.stringify({ dismiss: 'charge' }));
      return true;
    }
    if (!androidBridge.dismissAlertByKey) return false;
    androidBridge.dismissAlertByKey(ref);
  } catch {
    // ignore Android bridge errors
  }
  return true;
}

/** Silences alerts in the WebView2 / Android shell; with `ref`, only that alert's card is closed. */
export function stopNativeAlerts(ref?: string): void {
  if (ref && closeNativeCard(ref)) return;
  try {
    if (!ref) getWindowsWebView()?.postMessage?.(JSON.stringify({ type: 'dismiss-all-alerts' }));
  } catch {
    // ignore WebView2 postMessage errors
  }
  try {
    const androidBridge = getAndroidBridge();
    androidBridge?.stopNativeAlarmSound?.();
    // Both names cancel the same alarms; the second is only for older Android shells.
    if (androidBridge?.dismissActiveAlerts) androidBridge.dismissActiveAlerts();
    else androidBridge?.dismissAlarm?.();
  } catch {
    // ignore Android bridge errors
  }
}

export function clampBatteryLevel(levelPct: number): number {
  return Math.max(0, Math.min(100, Math.round(levelPct)));
}

export function clampChargeEtaMin(chargeTimeRemainingMin: number): number {
  if (typeof chargeTimeRemainingMin !== 'number' || !Number.isFinite(chargeTimeRemainingMin)) {
    return -1;
  }
  return Math.max(-1, Math.min(1440, Math.round(chargeTimeRemainingMin)));
}

/** Reads the native battery snapshot exposed by the Windows / Android shell. */
export function readNativeBatterySnapshot(): NativeBatteryReading | null {
  const androidBridge = getAndroidBridge();
  if (androidBridge?.getBatterySnapshotJson) {
    try {
      const parsed = JSON.parse(androidBridge.getBatterySnapshotJson()) as {
        levelPct?: number;
        charging?: boolean;
        chargeTimeRemainingMin?: number;
        deviceLabel?: string;
        temperatureC?: number;
        fastCharging?: boolean;
        thermalGuard?: boolean;
      };
      if (typeof parsed.levelPct === 'number') {
        return {
          levelPct: parsed.levelPct,
          charging: Boolean(parsed.charging),
          deviceLabel: parsed.deviceLabel || 'OnePlus 12R',
          chargeTimeRemainingMin:
            typeof parsed.chargeTimeRemainingMin === 'number' ? parsed.chargeTimeRemainingMin : -1,
          ...(typeof parsed.temperatureC === 'number' && Number.isFinite(parsed.temperatureC)
            ? { temperatureC: parsed.temperatureC }
            : {}),
          ...(typeof parsed.fastCharging === 'boolean' ? { fastCharging: parsed.fastCharging } : {}),
          ...(typeof parsed.thermalGuard === 'boolean' ? { thermalGuard: parsed.thermalGuard } : {}),
        };
      }
    } catch {
      // ignore malformed native battery JSON
    }
  }
  const nativeBattery = getNativeBatterySnapshotRaw();
  if (nativeBattery && typeof nativeBattery.levelPct === 'number') {
    return {
      levelPct: nativeBattery.levelPct,
      charging: Boolean(nativeBattery.charging),
      deviceLabel: nativeBattery.deviceLabel || 'OnePlus 12R',
      chargeTimeRemainingMin:
        typeof nativeBattery.chargeTimeRemainingMin === 'number'
          ? nativeBattery.chargeTimeRemainingMin
          : -1,
      chargeLimitPct: nativeBattery.chargeLimitPct,
      ...(typeof nativeBattery.temperatureC === 'number' && Number.isFinite(nativeBattery.temperatureC)
        ? { temperatureC: nativeBattery.temperatureC }
        : {}),
      ...(typeof nativeBattery.fastCharging === 'boolean' ? { fastCharging: nativeBattery.fastCharging } : {}),
      ...(typeof nativeBattery.thermalGuard === 'boolean' ? { thermalGuard: nativeBattery.thermalGuard } : {}),
      updatedAtMs: nativeBattery.updatedAtMs,
    };
  }
  return null;
}

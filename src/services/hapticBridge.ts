/**
 * Unified haptics. The ONLY module that touches `navigator.vibrate`.
 *
 * - Inside the Android APK, `haptic()` goes through the native `DayRhythmNative.triggerHaptic(type)`
 *   bridge (view haptics, then a USAGE_TOUCH Vibrator fallback). Alarm/pattern vibration inside the
 *   APK is owned by the native ReminderAlarmReceiver, so pattern/cancel calls are skipped there
 *   (WebView navigator.vibrate shakes erratically).
 * - In a plain browser everything falls back to navigator.vibrate.
 */
export type HapticKind = 'tick' | 'click' | 'heavy';

interface NativeHapticBridge {
  triggerHaptic?: (type: HapticKind) => void;
  hapticTick?: () => void;
}

function getNativeBridge(): NativeHapticBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { DayRhythmNative?: NativeHapticBridge }).DayRhythmNative;
}

function webVibrate(pattern: number | number[]): boolean {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return false;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;
  try {
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

/**
 * Short UI feedback (taps, drag steps, toggles). Callers must dedupe by snapped step themselves;
 * there is deliberately no time-based throttle here, so fast real steps are never swallowed.
 */
export function haptic(kind: HapticKind = 'tick'): void {
  const bridge = getNativeBridge();
  if (bridge) {
    try {
      if (typeof bridge.triggerHaptic === 'function') {
        bridge.triggerHaptic(kind);
      } else if (kind === 'tick' && typeof bridge.hapticTick === 'function') {
        bridge.hapticTick();
      }
    } catch {
      /* ignore: haptics are best-effort */
    }
    return;
  }
  webVibrate(10);
}

/** Multi-pulse pattern (alerts, chimes). Browser only; the APK's native alarm service owns these. */
export function vibratePattern(pattern: number[]): boolean {
  if (getNativeBridge()) return false;
  return webVibrate(pattern);
}

/**
 * One-shot alert cue (vibrate-only mode). Inside the APK it becomes a native tap of `kind`,
 * since the WebView pattern path is disabled there; in a browser it plays the pattern.
 */
export function vibrateAlertCue(pattern: number[], kind: HapticKind): boolean {
  if (getNativeBridge()) {
    haptic(kind);
    return true;
  }
  return webVibrate(pattern);
}

/** Stops any running browser vibration. No-op inside the APK. */
export function cancelVibration(): void {
  if (getNativeBridge()) return;
  webVibrate(0);
}

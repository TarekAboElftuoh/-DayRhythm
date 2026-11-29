/**
 * Unified web haptics. Inside the Android APK every tick goes through the native
 * `DayRhythmNative.triggerHaptic(type)` bridge (view haptics, then a USAGE_TOUCH Vibrator
 * fallback). In a plain browser it falls back to navigator.vibrate.
 */
export type HapticKind = 'tick' | 'click' | 'heavy';

interface NativeHapticBridge {
  triggerHaptic?: (type: HapticKind) => void;
  hapticTick?: () => void;
}

const MIN_GAP_MS = 30;
let lastFiredAt = 0;

export function haptic(kind: HapticKind = 'tick'): void {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastFiredAt < MIN_GAP_MS) return;
  lastFiredAt = now;

  const bridge = (window as Window & { DayRhythmNative?: NativeHapticBridge }).DayRhythmNative;
  if (bridge) {
    // Inside the APK never use navigator.vibrate (WebView shakes erratically).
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

  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(10);
    } catch {
      /* ignore */
    }
  }
}

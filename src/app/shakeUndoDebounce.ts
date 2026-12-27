export const SHAKE_UNDO_THRESHOLD_G = 2.6;
export const SHAKE_UNDO_COOLDOWN_MS = 1200;

export interface MotionAcceleration {
  x?: number | null;
  y?: number | null;
  z?: number | null;
}

/** True when total acceleration exceeds the shake-undo threshold (in g). */
export function isShakeUndoGesture(
  acc: MotionAcceleration | null | undefined,
  thresholdG = SHAKE_UNDO_THRESHOLD_G
): boolean {
  if (!acc) return false;
  const gx = (acc.x ?? 0) / 9.81;
  const gy = (acc.y ?? 0) / 9.81;
  const gz = (acc.z ?? 0) / 9.81;
  return Math.sqrt(gx * gx + gy * gy + gz * gz) > thresholdG;
}

/** Debounces shake-undo triggers so rapid double-shakes / multi-frame bursts fire once. */
export function createShakeUndoGate(cooldownMs = SHAKE_UNDO_COOLDOWN_MS) {
  let lastTriggerMs = -Infinity;
  return {
    tryAcquire(nowMs = Date.now()): boolean {
      if (nowMs - lastTriggerMs < cooldownMs) return false;
      lastTriggerMs = nowMs;
      return true;
    },
    reset(): void {
      lastTriggerMs = -Infinity;
    },
  };
}

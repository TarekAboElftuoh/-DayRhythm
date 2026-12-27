export const CASCADE_SHIFT_MIN = 5;
export const CASCADE_SHIFT_MAX = 120;
export const CASCADE_SHIFT_STEP = 5;
export const DEFAULT_CASCADE_SHIFT_MIN = 15;
/** Same choices as an alert snooze. The cascade slider still reaches the longer shifts. */
export const QUICK_DEFER_PRESETS = [5, 10, 15] as const;

export function clampCascadeShift(min: number | undefined): number {
  if (min === undefined || !Number.isFinite(min)) return DEFAULT_CASCADE_SHIFT_MIN;
  const snapped = Math.round(min / CASCADE_SHIFT_STEP) * CASCADE_SHIFT_STEP;
  return Math.min(CASCADE_SHIFT_MAX, Math.max(CASCADE_SHIFT_MIN, snapped));
}

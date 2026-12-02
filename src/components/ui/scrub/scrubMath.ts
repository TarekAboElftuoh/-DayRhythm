/** Pure scrub math (no DOM). */
export type Resolve = (prev: number, next: number) => number;

export const clampSnap = (v: number, min: number, max: number, step: number): number =>
  Math.max(min, Math.min(max, min + Math.round((v - min) / step) * step));

/** Relative scrub: `dx` px from `start` → snapped, clamped value. `resolve` may adjust (e.g. skip anchors). */
export function relativeValue(
  start: number, dx: number, pxPerStep: number, step: number, min: number, max: number, resolve?: Resolve,
): number {
  const next = clampSnap(start + Math.round(dx / pxPerStep) * step, min, max, step);
  return resolve ? clampSnap(resolve(start, next), min, max, step) : next;
}

/** Absolute tap: fraction of the track (0..1, already direction-corrected) → snapped, clamped value over [min, span]. */
export const absoluteValue = (frac: number, span: number, min: number, max: number, step: number): number =>
  clampSnap(frac * span, min, max, step);

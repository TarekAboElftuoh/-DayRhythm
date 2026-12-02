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

/** Absolute tap/direct drag: physical track fraction (0 = left) → snapped value. Default span = max - min. */
export const absoluteValue = (frac: number, span: number | undefined, min: number, max: number, step: number): number =>
  clampSnap(min + frac * (span ?? max - min), min, max, step);

/** Ranges up to this many steps map 1:1 to the track width; denser ones scrub by velocity. */
export const DIRECT_MAX_STEPS = 100;

const SLOW_PX_MS = 0.25;
const FAST_PX_MS = 1.5;
const MAX_MULT = 4.5;

/** Pointer speed (px/ms) → drag multiplier: 1x when slow, smoothstep up to 4.5x. */
export function velocityMultiplier(pxPerMs: number): number {
  const t = Math.max(0, Math.min(1, (pxPerMs - SLOW_PX_MS) / (FAST_PX_MS - SLOW_PX_MS)));
  return 1 + (MAX_MULT - 1) * t * t * (3 - 2 * t);
}

/** Add one pointer move to the accelerated drag distance. [lo, hi] stops overshoot past the range ends. */
export const accelerate = (acc: number, dx: number, dt: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, acc + dx * velocityMultiplier(Math.abs(dx) / Math.max(1, dt))));

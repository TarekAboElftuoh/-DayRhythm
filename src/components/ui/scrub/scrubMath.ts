/** Pure scrub math (no DOM). */
export type Resolve = (prev: number, next: number) => number;

const decimals = (n: number): number => String(n).split('.')[1]?.length ?? 0;

/** Snapped to the step and rounded to its decimals, so 0.1 steps never read 70.30000000000001. */
export const clampSnap = (v: number, min: number, max: number, step: number): number => {
  const snapped = Math.max(min, Math.min(max, min + Math.round((v - min) / step) * step));
  return Number(snapped.toFixed(Math.max(decimals(step), decimals(min))));
};

/** Pixels the pointer must leave the track vertically before fine-scrub engages. */
export const FINE_OFFSET_PX = 48;
export const FINE_RATE = 0.25;

/** Clamp a track fraction to [0, 1]. */
export const clamp01 = (f: number): number => Math.max(0, Math.min(1, f));

/** Physical pointer position on the track: 0 = left edge, 1 = right edge. */
export const pointerRatio = (clientX: number, rect: { left: number; width: number }): number =>
  clamp01((clientX - rect.left) / Math.max(1, rect.width));

/** Fine scrub in normalized [0, 1] fraction space for non-linear scales. */
export const fineFrac = (f: number, dx: number, width: number): number =>
  clamp01(f + (dx / Math.max(1, width)) * FINE_RATE);

/** Fine-scrub gate: disabled for RTL tracks and one-way custom `toValue` tracks without `fromValue`. */
export const canFineScrub = (rtl?: boolean, hasToValue?: boolean, hasFromValue?: boolean): boolean =>
  !rtl && (!hasToValue || Boolean(hasFromValue));

/** 1:1 absolute mapping. `span` defaults to max - min (time rulers use 1440). */
export const absoluteValue = (ratio: number, min: number, max: number, step: number, span = max - min): number =>
  clampSnap(min + ratio * span, min, max, step);

/** Vertical distance of the pointer outside the track (0 while on it). */
export const offTrack = (clientY: number, rect: { top: number; bottom: number }): number =>
  Math.max(0, rect.top - clientY, clientY - rect.bottom);

/** Engage past the offset; once engaged, stay until the pointer is back on the track. */
export const fineEngaged = (active: boolean, off: number): boolean => off > (active ? 0 : FINE_OFFSET_PX);

/** Fine scrub: 0.25x of the 1:1 rate, measured from where the pointer pulled away. */
export const fineValue = (
  anchorValue: number, dx: number, width: number, min: number, max: number, step: number, span = max - min,
): number => clampSnap(anchorValue + (dx / Math.max(1, width)) * span * FINE_RATE, min, max, step);

/** `resolve` may adjust a move (e.g. skip locked anchors); result stays snapped and clamped. */
export const resolveStep = (
  prev: number, next: number, min: number, max: number, step: number, resolve?: Resolve,
): number => (resolve ? clampSnap(resolve(prev, next), min, max, step) : next);

/** Slider keys. Left/Right follow the track direction; Up/Down and Home/End do not. */
export function keyValue(
  key: string, value: number, min: number, max: number, step: number, rtl?: boolean,
): number | null {
  const forward = rtl ? -1 : 1;
  switch (key) {
    case 'Home': return min;
    case 'End': return max;
    case 'ArrowUp': return clampSnap(value + step, min, max, step);
    case 'ArrowDown': return clampSnap(value - step, min, max, step);
    case 'ArrowRight': return clampSnap(value + forward * step, min, max, step);
    case 'ArrowLeft': return clampSnap(value - forward * step, min, max, step);
    default: return null;
  }
}

/** One stepper press: ±1 step, snapped and clamped. */
export const stepBy = (value: number, dir: 1 | -1, min: number, max: number, step: number): number =>
  clampSnap(value + dir * step, min, max, step);

/** Typed number (Latin or Arabic digits) → snapped, clamped value; null if not a number. */
export function parseTyped(text: string, min: number, max: number, step: number): number | null {
  const latin = text
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf))
    .replace(/[٫,]/g, '.')
    .trim();
  const n = latin ? Number(latin) : NaN;
  return Number.isFinite(n) ? clampSnap(n, min, max, step) : null;
}

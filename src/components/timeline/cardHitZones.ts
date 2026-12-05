/** Pure hit-zone sizes of an active timeline card. No React, no DOM. */

const TOUCH_MIN_CONTROLS_PX = 40;
const TOUCH_MIN_GRIP_WIDTH_PX = 160;
const TOUCH_GRIP_PX = 28;

export interface CardHitZones {
  /** Height of the bottom resize strip; 0 = no strip. */
  resizePx: number;
  /** Width of the move grip; 0 = no grip. */
  gripPx: number;
  /** Share of the card where tap edits and hold moves. */
  bodyFraction: number;
}

export function cardHitZones({ heightPx, widthPx, coarse }: { heightPx: number; widthPx: number; coarse: boolean }): CardHitZones {
  let resizePx: number;
  let gripPx: number;
  if (coarse) {
    const roomy = heightPx >= TOUCH_MIN_CONTROLS_PX;
    resizePx = roomy ? Math.min(14, heightPx * 0.25) : 0;
    gripPx = roomy && widthPx >= TOUCH_MIN_GRIP_WIDTH_PX ? TOUCH_GRIP_PX : 0;
  } else {
    // Mouse: unchanged sizes (compact cards scale the strip, taller ones use 22px).
    resizePx = heightPx < 54 ? Math.max(4, Math.round(Math.min(22, heightPx * 0.35))) : 22;
    gripPx = heightPx < 30 ? 18 : 28;
  }
  const area = heightPx * widthPx;
  const bodyFraction = area > 0 ? (Math.max(0, heightPx - resizePx) * Math.max(0, widthPx - gripPx)) / area : 1;
  return { resizePx, gripPx, bodyFraction };
}

/** Touch height of the resize edge: taller than the visible strip on cards over 48px; grows upward only. */
export const resizeHitPx = ({ heightPx, coarse, resizePx }: { heightPx: number; coarse: boolean; resizePx: number }): number =>
  coarse && resizePx > 0 && heightPx > 48 ? 24 : resizePx;

export const isInRect = (x: number, y: number, r: { left: number; right: number; top: number; bottom: number }): boolean =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

export const isCoarsePointer = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);

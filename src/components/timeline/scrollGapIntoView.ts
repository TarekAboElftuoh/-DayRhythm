/** Chip row under the sticky topbar (8px gap + 44px chips + 8px pad). */
const CHIPS_BAND_PX = 60;
const EDGE_PAD_PX = 12;

/** Pure: window.scrollBy delta that puts the gap in the clear band, centered, or top-aligned when taller. */
export function computeGapScrollDelta(rectTop: number, rectHeight: number, viewportH: number, topInsetPx: number): number {
  const clearTop = topInsetPx + EDGE_PAD_PX;
  const clearH = Math.max(0, viewportH - clearTop - EDGE_PAD_PX);
  const target = rectHeight >= clearH ? clearTop : clearTop + (clearH - rectHeight) / 2;
  return rectTop - target;
}

/** Scrolls the exact tapped gap into the clear area below the sticky topbar and chips. */
export function scrollGapIntoView(el: HTMLElement | null | undefined, reduce: boolean): void {
  if (!el) return;
  const topbar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 56;
  const rect = el.getBoundingClientRect();
  const delta = computeGapScrollDelta(rect.top, rect.height, window.innerHeight, topbar + CHIPS_BAND_PX);
  if (Math.abs(delta) < 1) return;
  window.scrollBy({ top: delta, behavior: reduce ? 'auto' : 'smooth' });
}

/** Chip row under the sticky topbar (8px gap + 44px chips + 8px pad). */
const CHIPS_BAND_PX = 60;
const EDGE_PAD_PX = 12;
/** Fixed mobile bottom nav height (< md breakpoint) so centered gaps stay clear of it. */
const MOBILE_BOTTOM_NAV_PX = 72;
const MOBILE_BREAKPOINT_PX = 768;

export type ScrollTarget = Window | HTMLElement;

/** Nearest scrollable vertical ancestor (e.g. borderless `<main>`), falling back to `window`. */
export function findScrollContainer(el: HTMLElement | null | undefined): ScrollTarget {
  let cur = el?.parentElement ?? null;
  while (cur && cur !== document.documentElement && cur !== document.body) {
    const oy = getComputedStyle(cur).overflowY;
    if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return cur;
    cur = cur.parentElement;
  }
  return window;
}

/** Visible viewport-coordinate bounds of the scroll container. */
export function getScrollContainerBounds(target: ScrollTarget): { top: number; bottom: number } {
  if (target === window) return { top: 0, bottom: window.innerHeight };
  const r = (target as HTMLElement).getBoundingClientRect();
  return { top: r.top, bottom: r.bottom };
}

/** Scrolls either `window` or an `HTMLElement` container by `delta` px vertically. */
export function scrollContainerBy(target: ScrollTarget, delta: number, behavior: ScrollBehavior): void {
  if (typeof target.scrollBy === 'function') {
    target.scrollBy({ top: delta, behavior });
  } else if (target !== window) {
    (target as HTMLElement).scrollTop += delta;
  }
}

/**
 * Pure: scroll delta that keeps the expanded gap in the clear band [clearTop..clearBottom].
 * - Gaps fitting the band are centered.
 * - Gaps taller than the band stay anchored where the user tapped when they already span the band,
 *   scrolling only if their top dropped below `clearTop` or bottom rose above `clearBottom`.
 */
export function computeGapScrollDelta(
  rectTop: number,
  rectHeight: number,
  viewportH: number,
  topInsetPx: number,
  viewTop = 0,
  bottomInsetPx = 0,
): number {
  const clearTop = viewTop + topInsetPx + EDGE_PAD_PX;
  const clearBottom = Math.max(clearTop, viewTop + viewportH - bottomInsetPx - EDGE_PAD_PX);
  const clearH = clearBottom - clearTop;
  if (rectHeight >= clearH) {
    if (rectTop > clearTop) return rectTop - clearTop;
    const rectBottom = rectTop + rectHeight;
    if (rectBottom < clearBottom) return rectBottom - clearBottom;
    return 0;
  }
  const target = clearTop + (clearH - rectHeight) / 2;
  return rectTop - target;
}

/**
 * Scrolls the expanded gap into the clear area below the sticky topbar and chips.
 * Uses `column`'s layout origin + `gapTopPx` (never the child's animated rect) so WAAPI FLIP
 * `translate` on grid slices can never distort the target position.
 */
export function scrollGapIntoView(
  column: HTMLElement | null | undefined,
  gapTopPx: number,
  gapHeightPx: number,
  reduce: boolean,
): void {
  if (!column) return;
  const scroller = findScrollContainer(column);
  const bounds = getScrollContainerBounds(scroller);
  const topbar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 56;
  const bottomInset = scroller === window && window.innerWidth < MOBILE_BREAKPOINT_PX ? MOBILE_BOTTOM_NAV_PX : 0;
  const rectTop = column.getBoundingClientRect().top + gapTopPx;
  const delta = computeGapScrollDelta(
    rectTop,
    gapHeightPx,
    bounds.bottom - bounds.top,
    topbar + CHIPS_BAND_PX,
    bounds.top,
    bottomInset,
  );
  if (Math.abs(delta) < 1) return;
  scrollContainerBy(scroller, delta, reduce ? 'auto' : 'smooth');
}

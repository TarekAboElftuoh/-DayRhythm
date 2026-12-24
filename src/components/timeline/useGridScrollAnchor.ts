import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import type { FreeWindow } from '../../types/dayrhythm';
import type { DayYMapper } from './dayYMapper';
import { findScrollContainer, getScrollContainerBounds, scrollContainerBy } from './scrollGapIntoView';

export interface ScrollAnchorPoint {
  minute: number;
  clientY: number;
}

interface PendingScrollAnchor extends ScrollAnchorPoint {
  gridHeightPx: number;
}

export interface GapTapAnchorInput {
  clientY: number;
  detail: number;
}

export const MIN_SCROLL_COMPENSATION_PX = 2;
const ACTIVE_OVERLAY_SELECTOR = '[aria-modal="true"], [data-vaul-drawer][data-state="open"], [role="menu"], [role="listbox"]';

export function hasBlockingOverlay(
  root: Pick<ParentNode, 'querySelector'> | null | undefined = typeof document !== 'undefined' ? document : null
): boolean {
  return Boolean(root?.querySelector(ACTIVE_OVERLAY_SELECTOR));
}

export function shouldCompensateScroll(params: {
  delta: number;
  columnHeightPx: number;
  prevGridHeightPx: number;
  nextGridHeightPx: number;
  overlayOpen: boolean;
}): boolean {
  if (params.overlayOpen) return false;
  if (params.columnHeightPx <= 0) return false;
  if (Math.abs(params.nextGridHeightPx - params.prevGridHeightPx) < 1) return false;
  return Math.abs(params.delta) >= MIN_SCROLL_COMPENSATION_PX;
}

/** Pure math: compute the anchor point from a gap tap (or gap top for keyboard activation). */
export function computeTapAnchor(
  columnTop: number,
  gapStartMin: number,
  minToY: (min: number) => number,
  yToMin: (y: number) => number,
  tap?: GapTapAnchorInput
): ScrollAnchorPoint {
  if (!tap || tap.detail === 0) {
    return {
      minute: gapStartMin,
      clientY: columnTop + minToY(gapStartMin),
    };
  }
  return {
    minute: yToMin(tap.clientY - columnTop),
    clientY: tap.clientY,
  };
}

/** Pure math: compute the anchor at viewport center, clamped to the grid's top/bottom bounds. */
export function computeCenterAnchor(
  columnTop: number,
  gridHeightPx: number,
  viewportHeight: number,
  yToMin: (y: number) => number
): ScrollAnchorPoint {
  const localY = Math.max(0, Math.min(gridHeightPx, viewportHeight / 2 - columnTop));
  return {
    minute: yToMin(localY),
    clientY: columnTop + localY,
  };
}

/** Pure math: window.scrollBy delta needed to keep the anchored minute at targetClientY. */
export function computeScrollAnchorDelta(
  columnTop: number,
  mappedY: number,
  targetClientY: number
): number {
  return columnTop + mappedY - targetClientY;
}

/** Keeps the tapped minute (or clamped viewport center on collapse) fixed on screen across scale changes. */
export function useGridScrollAnchor(
  columnRef: RefObject<HTMLDivElement | null>,
  yMap: DayYMapper,
  focusRange: FreeWindow | null
) {
  const pendingRef = useRef<PendingScrollAnchor | null>(null);
  const yMapRef = useRef(yMap);
  yMapRef.current = yMap;

  const saveTapAnchor = useCallback(
    (gapStartMin: number, tap?: GapTapAnchorInput) => {
      const col = columnRef.current;
      if (!col) return;
      const rect = col.getBoundingClientRect();
      if (rect.height <= 0) return;
      const map = yMapRef.current;
      const anchor = computeTapAnchor(rect.top, gapStartMin, map.minToY, map.yToMin, tap);
      pendingRef.current = { ...anchor, gridHeightPx: map.gridHeightPx };
    },
    [columnRef]
  );

  const saveCenterAnchor = useCallback(() => {
    const col = columnRef.current;
    if (!col) return;
    const rect = col.getBoundingClientRect();
    if (rect.height <= 0) return;
    const bounds = getScrollContainerBounds(findScrollContainer(col));
    if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) return;
    const map = yMapRef.current;
    const centerY = (bounds.top + bounds.bottom) / 2;
    const anchor = computeCenterAnchor(rect.top, map.gridHeightPx, centerY * 2, map.yToMin);
    pendingRef.current = { ...anchor, gridHeightPx: map.gridHeightPx };
  }, [columnRef]);

  useLayoutEffect(() => {
    const anchor = pendingRef.current;
    pendingRef.current = null;
    if (!anchor) return;
    const col = columnRef.current;
    if (!col) return;
    const rect = col.getBoundingClientRect();
    const map = yMapRef.current;
    const delta = computeScrollAnchorDelta(rect.top, map.minToY(anchor.minute), anchor.clientY);
    if (
      shouldCompensateScroll({
        delta,
        columnHeightPx: rect.height,
        prevGridHeightPx: anchor.gridHeightPx,
        nextGridHeightPx: map.gridHeightPx,
        overlayOpen: hasBlockingOverlay(),
      })
    ) {
      scrollContainerBy(findScrollContainer(col), delta, 'instant');
    }
  }, [focusRange, columnRef]);

  return { saveTapAnchor, saveCenterAnchor };
}

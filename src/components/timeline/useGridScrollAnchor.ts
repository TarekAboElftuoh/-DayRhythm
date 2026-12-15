import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import type { FreeWindow } from '../../types/dayrhythm';
import type { DayYMapper } from './dayYMapper';
import { findScrollContainer, getScrollContainerBounds, scrollContainerBy } from './scrollGapIntoView';

export interface ScrollAnchorPoint {
  minute: number;
  clientY: number;
}

export interface GapTapAnchorInput {
  clientY: number;
  detail: number;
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
  const pendingRef = useRef<ScrollAnchorPoint | null>(null);
  const yMapRef = useRef(yMap);
  yMapRef.current = yMap;

  const saveTapAnchor = useCallback(
    (gapStartMin: number, tap?: GapTapAnchorInput) => {
      const col = columnRef.current;
      if (!col) return;
      const rect = col.getBoundingClientRect();
      const map = yMapRef.current;
      pendingRef.current = computeTapAnchor(rect.top, gapStartMin, map.minToY, map.yToMin, tap);
    },
    [columnRef]
  );

  const saveCenterAnchor = useCallback(() => {
    const col = columnRef.current;
    if (!col) return;
    const rect = col.getBoundingClientRect();
    const map = yMapRef.current;
    const bounds = getScrollContainerBounds(findScrollContainer(col));
    const centerY = (bounds.top + bounds.bottom) / 2;
    pendingRef.current = computeCenterAnchor(rect.top, map.gridHeightPx, centerY * 2, map.yToMin);
  }, [columnRef]);

  useLayoutEffect(() => {
    const anchor = pendingRef.current;
    pendingRef.current = null;
    if (!anchor) return;
    const col = columnRef.current;
    if (!col) return;
    const delta = computeScrollAnchorDelta(
      col.getBoundingClientRect().top,
      yMapRef.current.minToY(anchor.minute),
      anchor.clientY
    );
    if (Math.abs(delta) >= 0.5) {
      scrollContainerBy(findScrollContainer(col), delta, 'instant');
    }
  }, [focusRange, columnRef]);

  return { saveTapAnchor, saveCenterAnchor };
}

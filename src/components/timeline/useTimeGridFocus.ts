import type { RefObject } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FreeWindow } from '../../types/dayrhythm';
import { overlapsRange } from './timeGridLayout';
import type { GapTapAnchorInput } from './useGridScrollAnchor';

/** DOM key of the expanded range's slot. */
export const FOCUS_DOM_KEY = 'focus';
/** Ignore taps inside an expanded slot right after expanding to prevent double-tap opening add modal. */
const EXPAND_TAP_GUARD_MS = 300;

export interface GridFocusAnchorCallbacks {
  saveTapAnchor: (gapStartMin: number, tap?: GapTapAnchorInput) => void;
  saveCenterAnchor: () => void;
}

/** Expanded-range focus state and outside-click/Escape collapse for the time grid. */
export function useTimeGridFocus(
  rootRef: RefObject<HTMLDivElement | null>,
  anchorRef?: RefObject<GridFocusAnchorCallbacks>,
  isDraggingRef?: RefObject<boolean>
) {
  const [focusRange, setFocusRange] = useState<FreeWindow | null>(null);
  const focusRangeRef = useRef(focusRange);
  focusRangeRef.current = focusRange;
  const expandedAtRef = useRef(0);

  const collapseGap = useCallback(() => {
    if (!focusRangeRef.current || isDraggingRef?.current) return;
    anchorRef?.current.saveCenterAnchor();
    setFocusRange(null);
  }, [anchorRef, isDraggingRef]);

  const collapseRef = useRef(collapseGap);
  collapseRef.current = collapseGap;

  const toggleGap = useCallback(
    (g: FreeWindow, tap?: GapTapAnchorInput) => {
      if (isDraggingRef?.current) return;
      if (overlapsRange(focusRangeRef.current, g.startMin, g.endMin)) return;
      anchorRef?.current.saveTapAnchor(g.startMin, tap);
      expandedAtRef.current = Date.now();
      setFocusRange(g);
    },
    [anchorRef, isDraggingRef]
  );

  const selectExpandedGap = useCallback(
    (
      g: FreeWindow,
      tap: GapTapAnchorInput | undefined,
      onSelectFreeGap?: (gap: FreeWindow) => void
    ) => {
      if (isDraggingRef?.current) return;
      if (Date.now() - expandedAtRef.current < EXPAND_TAP_GUARD_MS) return;
      anchorRef?.current.saveTapAnchor(g.startMin, tap);
      setFocusRange(null);
      onSelectFreeGap?.(g);
    },
    [anchorRef, isDraggingRef]
  );

  const hasFocus = focusRange !== null;
  // Collapse on Escape or on a click outside the grid (ignoring clicks inside role="dialog").
  useEffect(() => {
    if (!hasFocus) return;
    const onClick = (e: MouseEvent) => {
      if (isDraggingRef?.current) return;
      const path = e.composedPath();
      const root = rootRef.current;
      if (root && path.includes(root)) return;
      const inDialog = path.some(
        (node) => node instanceof Element && node.getAttribute('role') === 'dialog'
      );
      if (inDialog) return;
      collapseRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') collapseRef.current();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [hasFocus, rootRef, isDraggingRef]);

  return {
    focusRange,
    ticksVisible: hasFocus,
    toggleGap,
    selectExpandedGap,
    collapseRef,
  };
}

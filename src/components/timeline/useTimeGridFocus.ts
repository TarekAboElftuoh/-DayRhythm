import type { RefObject } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FreeWindow } from '../../types/dayrhythm';
import { overlapsRange } from './timeGridLayout';

/** Where an expanded gap's top edge lands in the viewport (share of viewport height). */
const GAP_TOP_RATIO = 0.15;
/** DOM key of the expanded range's slot, so the grid can scroll to it once expanded. */
export const FOCUS_DOM_KEY = 'focus';

/** Expanded-range focus state and outside-tap/Escape collapse for the time grid. */
export function useTimeGridFocus(rootRef: RefObject<HTMLDivElement | null>) {
  const [focusRange, setFocusRange] = useState<FreeWindow | null>(null);
  const focusRangeRef = useRef(focusRange);
  focusRangeRef.current = focusRange;
  const scrollRafRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
    },
    []
  );

  const scrollToFocus = useCallback(() => {
    if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = rootRef.current?.querySelector<HTMLElement>(`[data-gap-key="${FOCUS_DOM_KEY}"]`);
      if (!el) return;
      const delta = el.getBoundingClientRect().top - window.innerHeight * GAP_TOP_RATIO;
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'smooth' });
    });
  }, [rootRef]);

  const collapseGap = useCallback(() => {
    if (!focusRangeRef.current) return;
    setFocusRange(null);
  }, []);

  const collapseRef = useRef(collapseGap);
  collapseRef.current = collapseGap;

  const toggleGap = useCallback(
    (g: FreeWindow) => {
      if (overlapsRange(focusRangeRef.current, g.startMin, g.endMin)) return;
      setFocusRange(g);
      scrollToFocus();
    },
    [scrollToFocus]
  );

  const hasFocus = focusRange !== null;
  // Collapse on Escape or on a tap outside the grid. Taps on grid cards are inside, so dragging keeps it open.
  useEffect(() => {
    if (!hasFocus) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) collapseRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') collapseRef.current();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [hasFocus, rootRef]);

  return {
    focusRange,
    ticksVisible: hasFocus,
    toggleGap,
    collapseRef,
  };
}

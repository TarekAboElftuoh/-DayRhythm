import type { RefObject } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { animate, useMotionValue, type AnimationPlaybackControls } from 'framer-motion';
import type { FreeWindow } from '../../types/dayrhythm';
import { overlapsRange } from './timeGridLayout';

/** Where an expanded gap's top edge lands in the viewport (share of its height). */
const GAP_TOP_RATIO = 0.15;
/** DOM key of the expanded range's slot, so the grid can scroll to it once the tween lands. */
export const FOCUS_DOM_KEY = 'focus';
const TICK_THRESHOLD = 0.6;

/** Zoom tween, expanded-range focus tween, and gap tap/collapse for the time grid. */
export function useTimeGridFocus(rootRef: RefObject<HTMLDivElement | null>, onSelectFreeGap?: (gap: FreeWindow) => void) {
  // Single scale source: zoom commits only on tween completion while zoomMV drives GPU scaleY at 60fps.
  const [zoom, setZoom] = useState(1);
  const zoomMV = useMotionValue(1);
  const zoomAnimRef = useRef<AnimationPlaybackControls | null>(null);
  const animateZoom = useCallback((to: number, duration: number, onDone?: () => void) => {
    zoomAnimRef.current?.stop();
    zoomAnimRef.current = animate(zoomMV, to, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => {
        rootRef.current?.style.setProperty('--grid-zoom', v.toFixed(3));
      },
      onComplete: () => {
        setZoom(to);
        rootRef.current?.style.setProperty('--grid-zoom', String(to));
        onDone?.();
      },
    });
  }, [rootRef, zoomMV]);

  // Expanded range: focusRange is the minute span of the tapped gap. expandMV drives GPU/CSS var
  // transitions while React state commits only at the tick threshold (0.6) and completion (0/1).
  const [focusRange, setFocusRange] = useState<FreeWindow | null>(null);
  const [expandT, setExpandT] = useState(0);
  const [ticksVisible, setTicksVisible] = useState(false);
  const expandMV = useMotionValue(0);
  const expandAnimRef = useRef<AnimationPlaybackControls | null>(null);
  const focusRangeRef = useRef(focusRange);
  focusRangeRef.current = focusRange;
  const ticksVisibleRef = useRef(ticksVisible);
  ticksVisibleRef.current = ticksVisible;
  const onSelectFreeGapRef = useRef(onSelectFreeGap);
  onSelectFreeGapRef.current = onSelectFreeGap;

  const animateExpand = useCallback((to: number, duration: number, onDone?: () => void) => {
    expandAnimRef.current?.stop();
    expandAnimRef.current = animate(expandMV, to, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => {
        rootRef.current?.style.setProperty('--expand-t', v.toFixed(3));
        const nextTicks = focusRangeRef.current !== null && v >= TICK_THRESHOLD;
        if (nextTicks !== ticksVisibleRef.current) {
          ticksVisibleRef.current = nextTicks;
          setTicksVisible(nextTicks);
        }
      },
      onComplete: onDone,
    });
  }, [expandMV, rootRef]);

  useEffect(
    () => () => {
      zoomAnimRef.current?.stop();
      expandAnimRef.current?.stop();
    },
    []
  );
  // Expanded range is tweened in place: its top edge stays put, so a scroll to its top is all that's needed.
  const scrollToFocus = useCallback(() => {
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-gap-key="${FOCUS_DOM_KEY}"]`);
    if (!el) return;
    const delta = el.getBoundingClientRect().top - window.innerHeight * GAP_TOP_RATIO;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'smooth' });
  }, [rootRef]);

  const collapseGap = useCallback(() => {
    if (!focusRangeRef.current) return;
    animateExpand(0, 0.25, () => {
      ticksVisibleRef.current = false;
      setTicksVisible(false);
      setExpandT(0);
      setFocusRange(null);
    });
  }, [animateExpand]);
  // The outside-tap listener reads this ref, so it never needs to re-register when the callback changes.
  const collapseRef = useRef(collapseGap);
  collapseRef.current = collapseGap;

  const toggleGap = useCallback((g: FreeWindow) => {
    // A tap inside the expanded range does nothing: only the close pill, Escape, or an outside tap collapse it.
    const current = focusRangeRef.current;
    if (overlapsRange(current, g.startMin, g.endMin)) return;
    expandAnimRef.current?.stop();
    expandMV.set(0);
    ticksVisibleRef.current = false;
    setTicksVisible(false);
    setExpandT(1);
    setFocusRange(g);
    animateExpand(1, current ? 0.3 : 0.35, scrollToFocus);
    onSelectFreeGapRef.current?.(g);
  }, [animateExpand, expandMV, scrollToFocus]);

  const hasFocus = focusRange !== null;
  // Collapse on Escape or on a tap outside the grid. Taps on grid cards are inside, so dragging into the gap keeps it open.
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
  return { zoom, zoomMV, animateZoom, focusRange, expandT, expandMV, ticksVisible, toggleGap, collapseRef };
}

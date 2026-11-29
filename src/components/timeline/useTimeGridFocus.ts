import type { RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';
import { animate, type AnimationPlaybackControls } from 'framer-motion';
import type { FreeWindow } from '../../types/dayrhythm';
import { overlapsRange } from './timeGridLayout';

/** Where an expanded gap's top edge lands in the viewport (share of its height). */
const GAP_TOP_RATIO = 0.15;
/** DOM key of the expanded range's slot, so the grid can scroll to it once the tween lands. */
export const FOCUS_DOM_KEY = 'focus';

/** Zoom tween, expanded-range focus tween, and gap tap/collapse for the time grid. Moved verbatim from TimeGrid. */
export function useTimeGridFocus(rootRef: RefObject<HTMLDivElement | null>, onSelectFreeGap?: (gap: FreeWindow) => void) {
  // Single scale source: zoom multiplies px/min and the sleep cap, so the mapper, slices,
  // locked bounds, now-line and drag math all rescale together.
  const [zoom, setZoom] = useState(1);
  // Tween the zoom number itself (not CSS top/height) so the scroll anchor and drag math stay in step.
  // Starting a new tween stops the old one, so a quick drop reverses from wherever the zoom is.
  const zoomValueRef = useRef(1);
  const zoomAnimRef = useRef<AnimationPlaybackControls | null>(null);
  const animateZoom = (to: number, duration: number, onDone?: () => void) => {
    zoomAnimRef.current?.stop();
    zoomAnimRef.current = animate(zoomValueRef.current, to, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => {
        zoomValueRef.current = v;
        setZoom(v);
      },
      onComplete: onDone,
    });
  };

  // Expanded range: focusRange is the minute span of the tapped gap. It stays fixed when blocks are
  // dropped inside it, so focus survives those edits. expandT tweens it from compressed (0) to expanded (1).
  const [focusRange, setFocusRange] = useState<FreeWindow | null>(null);
  const [expandT, setExpandT] = useState(0);
  const expandTRef = useRef(0);
  const expandAnimRef = useRef<AnimationPlaybackControls | null>(null);
  const animateExpand = (to: number, duration: number, onDone?: () => void) => {
    expandAnimRef.current?.stop();
    expandAnimRef.current = animate(expandTRef.current, to, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => {
        expandTRef.current = v;
        setExpandT(v);
      },
      onComplete: onDone,
    });
  };
  useEffect(
    () => () => {
      zoomAnimRef.current?.stop();
      expandAnimRef.current?.stop();
    },
    []
  );
  // Expanded range is tweened in place: its top edge stays put, so a scroll to its top is all that's needed.
  const scrollToFocus = () => {
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-gap-key="${FOCUS_DOM_KEY}"]`);
    if (!el) return;
    const delta = el.getBoundingClientRect().top - window.innerHeight * GAP_TOP_RATIO;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'smooth' });
  };

  const collapseGap = () => {
    if (!focusRange) return;
    animateExpand(0, 0.3, () => setFocusRange(null));
  };
  // The outside-tap listener reads this ref, so it never needs to re-register when the callback changes.
  const collapseRef = useRef(collapseGap);
  collapseRef.current = collapseGap;

  const toggleGap = (g: FreeWindow) => {
    // A tap inside the expanded range does nothing: only the close pill, Escape, or an outside tap collapse it.
    if (overlapsRange(focusRange, g.startMin, g.endMin)) return;
    expandAnimRef.current?.stop();
    expandTRef.current = 0;
    setExpandT(0);
    setFocusRange(g);
    animateExpand(1, focusRange ? 0.3 : 0.35, scrollToFocus);
    onSelectFreeGap?.(g);
  };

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
  }, [hasFocus]);
  return { zoom, animateZoom, focusRange, expandT, toggleGap, collapseRef };
}

import { useLayoutEffect, useRef, type DependencyList, type RefObject } from 'react';
import { useReducedMotion } from 'framer-motion';

const FLIP_MS = 200;
const MIN_DELTA_PX = 1;

/**
 * FLIP reflow for the time grid: when a gap expands/collapses and the y-map shifts, each already
 * mounted slice glides from its old `top` to the new one via the independent `translate` property
 * (so card `transform`s stay untouched). Slice DOM nodes are React-keyed by slice key, so node
 * identity is the key. Reads inline `style.top` only (no layout reads, no forced reflow).
 * Off under reduced motion and while `paused` (dragging); newly mounted nodes are skipped.
 */
export function useTimeGridFlip(
  columnRef: RefObject<HTMLElement | null>,
  paused: boolean,
  deps: DependencyList,
): void {
  const reduced = !!useReducedMotion();
  const tops = useRef(new WeakMap<HTMLElement, number>());
  const running = useRef(new WeakMap<HTMLElement, Animation>());

  useLayoutEffect(() => {
    const column = columnRef.current;
    if (!column) return;
    const animate = !reduced && !paused;
    column.querySelectorAll<HTMLElement>('[style*="top"]').forEach((el) => {
      const parent = el.parentElement;
      if (parent !== column && !parent?.classList.contains('contents')) return;
      const top = parseFloat(el.style.top);
      if (!Number.isFinite(top)) return;
      const prev = tops.current.get(el);
      tops.current.set(el, top);
      if (prev === undefined) return;
      running.current.get(el)?.cancel();
      const delta = prev - top;
      if (!animate || Math.abs(delta) < MIN_DELTA_PX || typeof el.animate !== 'function') return;
      const flip = el.animate(
        [{ translate: `0 ${delta}px` }, { translate: '0 0' }],
        { duration: FLIP_MS, easing: 'ease-out' },
      );
      running.current.set(el, flip);
      flip.onfinish = () => { if (running.current.get(el) === flip) running.current.delete(el); };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, paused, ...deps]);
}

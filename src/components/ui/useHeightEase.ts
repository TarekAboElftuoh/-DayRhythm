import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useReducedMotion } from 'framer-motion';

/**
 * Eases a box between the natural heights of its views when `view` changes. The content swaps at once and
 * is never remounted or wrapped; clipping exists only while the height moves, so sticky children keep working.
 */
export function useHeightEase<T extends HTMLElement>(view: string): RefObject<T | null> {
  const ref = useRef<T>(null);
  const last = useRef<number | null>(null);
  const running = useRef<Animation | null>(null);
  const reduced = !!useReducedMotion();

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    const from = running.current ? box.getBoundingClientRect().height : last.current;
    running.current?.cancel();
    running.current = null;
    let frame = 0;
    const settle = (start: number | null, duration: number) => {
      const to = box.offsetHeight;
      last.current = to;
      if (reduced || start === null || Math.abs(to - start) <= 1) return;
      const ease = box.animate(
        [{ height: `${start}px`, overflow: 'clip' }, { height: `${to}px`, overflow: 'clip' }],
        { duration, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)' },
      );
      running.current = ease;
      ease.onfinish = () => {
        if (running.current !== ease) return;
        running.current = null;
        // Content that grew meanwhile (a lazy row, a banner) eases in too.
        settle(to, 160);
      };
    };
    if (reduced || from === null) settle(from, 280);
    else {
      // Lists finish laying out after this effect: hold the old height for one frame, then measure the real target.
      const hold = box.animate({ height: [`${from}px`, `${from}px`], overflow: ['clip', 'clip'] }, 1000);
      running.current = hold;
      frame = requestAnimationFrame(() => {
        if (running.current !== hold) return;
        hold.cancel();
        running.current = null;
        settle(from, 280);
      });
    }
    const observer = new ResizeObserver(() => { if (!running.current) last.current = box.offsetHeight; });
    observer.observe(box);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [view, reduced]);

  useLayoutEffect(() => () => running.current?.cancel(), []);
  return ref;
}

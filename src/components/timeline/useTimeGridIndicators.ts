import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { LockedInterval } from './timelineCollision';

/** Flashes a wall for a moment when a drag first stops on it. */
export function useBoundaryFlash(blocked: LockedInterval | null | undefined): LockedInterval | null {
  const key = blocked ? `${blocked.start}-${blocked.end}` : null;
  const [flash, setFlash] = useState<LockedInterval | null>(null);
  useEffect(() => {
    if (!blocked) return;
    setFlash(blocked);
    const timer = window.setTimeout(() => setFlash(null), 400);
    return () => window.clearTimeout(timer);
    // Re-trigger the border flash only when clamping onto a distinct boundary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return flash;
}

/** The screen band the Now chip floats in, as an observer margin. */
const CHIP_BAND = '-86% 0px -8% 0px';

/** Whether the now line left the viewport, and which way it went. The chip only floats over the grid itself. */
export function useNowVisibility(sentinel: RefObject<HTMLDivElement | null>, nowTopPx: number) {
  const [direction, setDirection] = useState<'up' | 'down' | null>(null);
  const [gridUnderChip, setGridUnderChip] = useState(false);
  useEffect(() => {
    const grid = sentinel.current?.parentElement;
    if (!grid || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(([entry]) => { if (entry) setGridUnderChip(entry.isIntersecting); }, { threshold: 0, rootMargin: CHIP_BAND });
    obs.observe(grid);
    return () => obs.disconnect();
  }, [sentinel]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry) setDirection(entry.isIntersecting ? null : entry.boundingClientRect.top < 0 ? 'up' : 'down');
      },
      { threshold: 0, rootMargin: '-56px 0px -48px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [sentinel, nowTopPx]);
  const scrollToNow = useCallback(() => {
    sentinel.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [sentinel]);
  return { nowOutOfView: direction !== null && gridUnderChip, nowDirection: direction, scrollToNow };
}

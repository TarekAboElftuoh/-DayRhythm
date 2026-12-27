import { useCallback, useRef } from 'react';

const EDGE_ZONE_PX = 64;
const EDGE_MAX_SPEED_PX_SEC = 520;

/**
 * Drives a requestAnimationFrame auto-scroll loop whenever a dragged pointer enters the top or
 * bottom 64px viewport edge, feeding the actual window scroll delta into `onScrollDelta`.
 */
export function useEdgeAutoScroll(onScrollDelta: (actualDy: number) => boolean) {
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef(0);
  const accumRef = useRef(0);
  const lastClientYRef = useRef<number | null>(null);
  const onDeltaRef = useRef(onScrollDelta);
  onDeltaRef.current = onScrollDelta;

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastTsRef.current = 0;
    accumRef.current = 0;
    lastClientYRef.current = null;
  }, []);

  const step = useCallback(
    (ts: number) => {
      const clientY = lastClientYRef.current;
      if (clientY === null) {
        stop();
        return;
      }
      const vh = window.innerHeight;
      let ratio = 0;
      if (clientY < EDGE_ZONE_PX) ratio = -Math.min(1, (EDGE_ZONE_PX - clientY) / EDGE_ZONE_PX);
      else if (clientY > vh - EDGE_ZONE_PX) ratio = Math.min(1, (clientY - (vh - EDGE_ZONE_PX)) / EDGE_ZONE_PX);

      if (ratio === 0) {
        stop();
        return;
      }

      const dt = lastTsRef.current ? Math.min(0.05, (ts - lastTsRef.current) / 1000) : 1 / 60;
      lastTsRef.current = ts;
      accumRef.current += ratio * EDGE_MAX_SPEED_PX_SEC * dt;
      const intStep = Math.trunc(accumRef.current);
      accumRef.current -= intStep;
      if (intStep !== 0) {
        const prevY = window.scrollY;
        window.scrollBy({ top: intStep, behavior: 'instant' as ScrollBehavior });
        const actualDy = window.scrollY - prevY;
        if (actualDy !== 0 && !onDeltaRef.current(actualDy)) {
          stop();
          return;
        }
      }
      rafRef.current = requestAnimationFrame(step);
    },
    [stop]
  );

  const update = useCallback(
    (clientY: number) => {
      lastClientYRef.current = clientY;
      const inZone = clientY < EDGE_ZONE_PX || clientY > window.innerHeight - EDGE_ZONE_PX;
      if (inZone && rafRef.current === null) {
        lastTsRef.current = 0;
        rafRef.current = requestAnimationFrame(step);
      } else if (!inZone && rafRef.current !== null) {
        stop();
      }
    },
    [step, stop]
  );

  return { updateEdgeScroll: update, stopEdgeScroll: stop };
}

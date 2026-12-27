import { useEffect, useRef, useState } from 'react';
import { haptic } from '../services/hapticBridge';
import {
  OPEN_DIALOG_SELECTOR,
  PULL_TRIGGER_PX,
  canStartPull,
  classifyPull,
  isBlockedPullTarget,
  shouldRefresh,
} from '../utils/pullGesture';

/** Pull down on the Today tab to run `onRefresh` (data only, never a page reload). */
export function usePullToRefresh(isTodayTab: boolean, onRefresh: () => Promise<unknown>) {
  const [pullPx, setPullPx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const lastRefreshRef = useRef(0);

  useEffect(() => {
    if (!isTodayTab) return;
    let origin: { x: number; y: number } | null = null;
    let pulling = false;
    let distance = 0;
    let rafId: number | null = null;
    let queuedPx = 0;

    const reset = () => {
      // The blocking listener exists only during a valid touch, so normal scrolling stays passive.
      window.removeEventListener('touchmove', onMove);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      origin = null;
      pulling = false;
      distance = 0;
      queuedPx = 0;
      setPullPx(0);
    };

    function onMove(e: TouchEvent) {
      if (!origin || e.touches.length !== 1) return reset();
      const dx = e.touches[0].clientX - origin.x;
      const dy = e.touches[0].clientY - origin.y;
      if (!pulling) {
        const phase = classifyPull(dx, dy);
        if (phase === 'cancel') return reset();
        // Hold early downward moves, or the browser claims the touch before 12px.
        if (dy > 0 && dy >= Math.abs(dx) && e.cancelable) e.preventDefault();
        if (phase === 'pending') return;
        pulling = true;
      }
      if (e.cancelable) e.preventDefault();
      distance = dy;
      queuedPx = Math.max(0, Math.min(dy, PULL_TRIGGER_PX));
      if (rafId === null) {
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          setPullPx(queuedPx);
        });
      }
    }

    const onStart = (e: TouchEvent) => {
      reset();
      const target = e.target instanceof Element ? e.target : null;
      const valid = canStartPull({
        isTodayTab,
        scrollTop: window.scrollY,
        touches: e.touches.length,
        dialogOpen: Boolean(document.querySelector(OPEN_DIALOG_SELECTOR)),
        blockedTarget: isBlockedPullTarget<Element>(target, (el) => window.getComputedStyle(el)),
      });
      if (!valid) return;
      origin = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      window.addEventListener('touchmove', onMove, { passive: false });
    };

    const onEnd = () => {
      if (pulling && shouldRefresh(distance, Date.now(), lastRefreshRef.current)) {
        lastRefreshRef.current = Date.now();
        haptic('click');
        setRefreshing(true);
        void onRefreshRef.current()
          .catch(() => {})
          .finally(() => setRefreshing(false));
      }
      reset();
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', reset);
    return () => {
      reset();
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', reset);
    };
  }, [isTodayTab]);

  return { pullPx, refreshing };
}

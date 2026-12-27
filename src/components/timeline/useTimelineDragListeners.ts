import { useEffect, type RefObject } from 'react';
import type { DragSession, PendingTouchHold } from './timelineDragTypes';

export function useTimelineDragListeners(
  sessionRef: RefObject<DragSession | null>,
  pendingTouchRef: RefObject<PendingTouchHold | null>,
  activeTouchLockRef: RefObject<boolean>,
  suppressClickTimerRef: RefObject<number | null>,
  cancelSession: () => void,
  clearPendingTouch: () => void,
  setRefreshHint: (active: boolean) => void,
  stopEdgeScroll: () => void,
) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sessionRef.current) {
        e.preventDefault();
        e.stopPropagation();
        cancelSession();
      }
    };
    let touchMoveAttached = false;
    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchLockRef.current && e.cancelable) e.preventDefault();
    };
    const detachTouchMove = () => {
      if (!touchMoveAttached) return;
      touchMoveAttached = false;
      window.removeEventListener('touchmove', onTouchMove);
    };
    const onTouchStart = () => {
      if ((activeTouchLockRef.current || pendingTouchRef.current) && !touchMoveAttached) {
        touchMoveAttached = true;
        window.addEventListener('touchmove', onTouchMove, { passive: false });
      }
    };
    const onScroll = () => {
      if (pendingTouchRef.current) clearPendingTouch();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', detachTouchMove, { passive: true });
    window.addEventListener('touchcancel', detachTouchMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', detachTouchMove);
      window.removeEventListener('touchcancel', detachTouchMove);
      detachTouchMove();
      window.removeEventListener('scroll', onScroll);
      if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
      clearPendingTouch();
      stopEdgeScroll();
      setRefreshHint(false);
    };
  }, [sessionRef, pendingTouchRef, activeTouchLockRef, suppressClickTimerRef, cancelSession, clearPendingTouch, setRefreshHint, stopEdgeScroll]);
}

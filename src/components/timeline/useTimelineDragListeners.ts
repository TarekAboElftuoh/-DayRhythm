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
    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchLockRef.current && e.cancelable) e.preventDefault();
    };
    const onScroll = () => {
      if (pendingTouchRef.current) clearPendingTouch();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('scroll', onScroll);
      if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
      clearPendingTouch();
      stopEdgeScroll();
      setRefreshHint(false);
    };
  }, [sessionRef, pendingTouchRef, activeTouchLockRef, suppressClickTimerRef, cancelSession, clearPendingTouch, setRefreshHint, stopEdgeScroll]);
}

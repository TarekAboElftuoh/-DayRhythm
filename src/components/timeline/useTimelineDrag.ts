import { useCallback, useEffect, useRef, useState } from 'react';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { setHighRefreshHint } from '../../services/nativeBridgeTypes';
import { normalizeLockedIntervals, type LockedInterval } from './timelineCollision';
import type { DragMode } from '../../engines/rhythm/resizeClamp';
import { useEdgeAutoScroll } from './useEdgeAutoScroll';
import { createDragSession, type ActiveTimelineDrag, type DragSession, type PendingTouchHold } from './timelineDragTypes';
import {
  computeSnapBucket, didEnterNewBlockedInterval, exceededDragThreshold, exceededLongPressSlop,
  isSameDragPreview, LONG_PRESS_MS, PX_PER_HOUR, PX_PER_MIN, revalidateDragDrop, stepDragFrame,
  type TimelineYScale,
} from './timelineDragMath';

export type { ActiveTimelineDrag } from './timelineDragTypes';
export { PX_PER_HOUR, PX_PER_MIN };

export function useTimelineDrag(params: {
  lockedBlocks: DayTimelineLockedBlock[];
  /** Walls of the dragged item; omitted = the locked blocks. */
  wallsFor?: (item: DayTimelinePlacedItem) => LockedInterval[];
  edgesFor?: (item: DayTimelinePlacedItem) => readonly number[];
  pxPerMin?: number;
  yScale?: TimelineYScale;
  onCommitDrag?: (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number; mode: DragMode }) => Promise<void> | void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}) {
  const { onCommitDrag, onDragStart, onDragEnd } = params;
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const [dragState, setDragState] = useState<ActiveTimelineDrag | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const lastTickRef = useRef({ value: NaN, at: 0 });
  const sessionRef = useRef<DragSession | null>(null);
  const pendingTouchRef = useRef<PendingTouchHold | null>(null);
  const activeTouchLockRef = useRef(false);
  const lastEmitRef = useRef<ActiveTimelineDrag | null>(null);
  const highRefreshRef = useRef(false);

  const setRefreshHint = useCallback((active: boolean) => {
    if (highRefreshRef.current === active) return;
    highRefreshRef.current = active;
    setHighRefreshHint(active);
  }, []);

  // Re-render the grid only when the preview actually changes.
  const emitDrag = useCallback((next: ActiveTimelineDrag) => {
    const prev = lastEmitRef.current;
    if (isSameDragPreview(prev, next)) return;
    if (didEnterNewBlockedInterval(prev, next)) haptic('thud');
    lastEmitRef.current = next;
    setDragState(next);
  }, []);

  const armSuppressClick = useCallback(() => {
    suppressNextClickRef.current = true;
    if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressClickTimerRef.current = null;
      suppressNextClickRef.current = false;
    }, 80);
  }, []);

  const clearPendingTouch = useCallback(() => {
    const pending = pendingTouchRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timerId);
    pendingTouchRef.current = null;
  }, []);

  const applyFrameDelta = useCallback((s: DragSession, frameDy: number) => {
    const p = paramsRef.current;
    const { preview, tickValue } = stepDragFrame(s, frameDy, p.pxPerMin ?? PX_PER_MIN, p.yScale);
    const bucket = computeSnapBucket(tickValue);
    if (bucket !== lastTickRef.current.value) {
      lastTickRef.current = { value: bucket, at: Date.now() };
      haptic('tick');
    }
    emitDrag(preview);
  }, [emitDrag]);

  const { updateEdgeScroll, stopEdgeScroll } = useEdgeAutoScroll((actualDy) => {
    const s = sessionRef.current;
    if (!s || !s.hasMoved) return false;
    applyFrameDelta(s, actualDy);
    return true;
  });

  const cancelSession = useCallback((captureTarget?: HTMLElement | null) => {
    clearPendingTouch();
    const s = sessionRef.current;
    if (!s) return;
    sessionRef.current = null;
    activeTouchLockRef.current = false;
    stopEdgeScroll();
    const el = captureTarget ?? s.targetEl;
    try { if (el?.hasPointerCapture(s.pointerId)) el.releasePointerCapture(s.pointerId); } catch { /* ignore */ }
    setRefreshHint(false);
    setDragState(null);
    if (s.hasMoved) {
      paramsRef.current.onDragEnd?.();
      armSuppressClick();
    }
  }, [armSuppressClick, clearPendingTouch, setRefreshHint, stopEdgeScroll]);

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
  }, [cancelSession, clearPendingTouch, setRefreshHint, stopEdgeScroll]);

  const readWalls = (item: DayTimelinePlacedItem) => {
    const p = paramsRef.current;
    return p.wallsFor?.(item) ?? normalizeLockedIntervals(p.lockedBlocks);
  };

  const createSession = (
    pointerId: number, targetEl: HTMLElement | null, clientY: number,
    item: DayTimelinePlacedItem, mode: 'move' | 'resize', hasMoved: boolean
  ): DragSession => {
    lastTickRef.current = { value: NaN, at: 0 };
    lastEmitRef.current = null;
    const edges = mode === 'move' ? paramsRef.current.edgesFor?.(item) : undefined;
    return createDragSession(pointerId, targetEl, clientY, item, mode, hasMoved, readWalls(item), edges);
  };
  const startGesture = (e: React.PointerEvent<HTMLElement>, item: DayTimelinePlacedItem, mode: 'move' | 'resize', fromHandle = false) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    clearPendingTouch();

    if (mode === 'move' && e.pointerType === 'touch' && !fromHandle) {
      const target = e.currentTarget;
      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      const timerId = window.setTimeout(() => {
        pendingTouchRef.current = null;
        haptic('heavy');
        activeTouchLockRef.current = true;
        try { target.setPointerCapture(pointerId); } catch { /* ignore */ }
        const s = createSession(pointerId, target, startY, item, 'move', true);
        sessionRef.current = s;
        setRefreshHint(true);
        paramsRef.current.onDragStart?.();
        emitDrag({
          mode: 'move', item, startMin: s.initialStartMin, durationMin: s.initialDurationMin,
          hasMoved: true, skippedLocked: false, blockedInterval: null,
        });
      }, LONG_PRESS_MS);
      pendingTouchRef.current = { pointerId, target, startClientX: startX, startClientY: startY, timerId };
      return;
    }

    e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    sessionRef.current = createSession(e.pointerId, e.currentTarget, e.clientY, item, mode, false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const pending = pendingTouchRef.current;
    if (pending && e.pointerId === pending.pointerId) {
      if (exceededLongPressSlop(pending.startClientX, pending.startClientY, e.clientX, e.clientY)) clearPendingTouch();
      return;
    }
    const s = sessionRef.current;
    if (!s || e.pointerId !== s.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    if (!s.hasMoved && !exceededDragThreshold(s.startClientY, e.clientY)) return;
    if (!s.hasMoved) {
      s.hasMoved = true;
      setRefreshHint(true);
      onDragStart?.();
    }
    const frameDy = e.clientY - s.lastClientY;
    s.lastClientY = e.clientY;
    applyFrameDelta(s, frameDy);
    updateEdgeScroll(e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    if (pendingTouchRef.current?.pointerId === e.pointerId) {
      clearPendingTouch();
      return;
    }
    const s = sessionRef.current;
    if (!s || e.pointerId !== s.pointerId) return;
    if (e.type === 'pointercancel') {
      cancelSession(e.currentTarget);
      return;
    }
    sessionRef.current = null;
    activeTouchLockRef.current = false;
    stopEdgeScroll();
    try { if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    setRefreshHint(false);
    setDragState(null);
    if (!s.hasMoved) return;
    onDragEnd?.(); // first: drops the drag-session wall cache, so the re-check reads fresh walls
    armSuppressClick();
    if (s.lastStartMin === s.initialStartMin && s.lastDurationMin === s.initialDurationMin) return;
    const drop = revalidateDragDrop(s, readWalls(s.item));
    if (drop && (drop.startMin !== s.initialStartMin || drop.durationMin !== s.initialDurationMin)) {
      void onCommitDrag?.(s.item, drop);
    }
  };

  const consumeClickAllowed = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return false;
    }
    return true;
  };

  return {
    dragState,
    startMove: (e: React.PointerEvent<HTMLElement>, item: DayTimelinePlacedItem, fromHandle = false) =>
      startGesture(e, item, 'move', fromHandle),
    startResize: (e: React.PointerEvent<HTMLElement>, item: DayTimelinePlacedItem) =>
      startGesture(e, item, 'resize'),
    handlePointerMove,
    handlePointerEnd,
    consumeClickAllowed,
  };
}

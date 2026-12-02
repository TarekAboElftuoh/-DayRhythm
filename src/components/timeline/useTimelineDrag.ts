import { useCallback, useEffect, useRef, useState } from 'react';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import {
  MIN_DURATION_MIN,
  MINUTES_PER_DAY,
  normalizeLockedIntervals,
  resolveMoveClamped,
  resolveResizeClamped,
  type LockedInterval,
} from './timelineCollision';
import { useEdgeAutoScroll } from './useEdgeAutoScroll';

export const PX_PER_HOUR = 64;
export const PX_PER_MIN = PX_PER_HOUR / 60;
const LONG_PRESS_MS = 220;
const LONG_PRESS_SLOP_PX = 8;

export interface ActiveTimelineDrag {
  mode: 'move' | 'resize';
  item: DayTimelinePlacedItem;
  startMin: number;
  durationMin: number;
  hasMoved: boolean;
  skippedLocked: boolean;
  blockedInterval: LockedInterval | null;
}

interface DragSession {
  mode: 'move' | 'resize';
  item: DayTimelinePlacedItem;
  pointerId: number;
  targetEl: HTMLElement | null;
  startClientY: number;
  initialStartMin: number;
  initialDurationMin: number;
  lastStartMin: number;
  lastDurationMin: number;
  lastClientY: number;
  rawStartMin: number;
  rawDurationMin: number;
  hasMoved: boolean;
  locked: LockedInterval[];
}

interface PendingTouchHold {
  pointerId: number;
  target: HTMLElement;
  startClientX: number;
  startClientY: number;
  timerId: number;
}

export function useTimelineDrag(params: {
  lockedBlocks: DayTimelineLockedBlock[];
  pxPerMin?: number;
  yScale?: { minToY: (min: number) => number; yToMin: (y: number) => number };
  tickStepMin?: number;
  onCommitDrag?: (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number }) => Promise<void> | void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}) {
  const { pxPerMin = PX_PER_MIN, onCommitDrag, onDragStart, onDragEnd } = params;
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const [dragState, setDragState] = useState<ActiveTimelineDrag | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const lastTickRef = useRef({ value: NaN, at: 0 });
  const sessionRef = useRef<DragSession | null>(null);
  const pendingTouchRef = useRef<PendingTouchHold | null>(null);
  const activeTouchLockRef = useRef(false);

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
    const scale = p.pxPerMin ?? PX_PER_MIN;
    const toY = p.yScale ? p.yScale.minToY : (m: number) => m * scale;
    const toMin = p.yScale ? p.yScale.yToMin : (y: number) => y / scale;
    const tickStep = p.tickStepMin ?? (scale > PX_PER_MIN ? 1 : 5);
    const maybeTick = (value: number) => {
      const bucket = Math.round(value / tickStep);
      if (bucket === lastTickRef.current.value) return;
      lastTickRef.current = { value: bucket, at: Date.now() };
      haptic('tick');
    };

    if (s.mode === 'move') {
      s.rawStartMin = toMin(toY(s.rawStartMin) + frameDy);
      const localScale = Math.abs(toY(s.lastStartMin + 1) - toY(s.lastStartMin)) || scale;
      const overshootMin = Math.max(2, Math.min(15, Math.round(16 / Math.max(0.1, localScale))));
      const res = resolveMoveClamped(s.rawStartMin, s.initialDurationMin, s.initialStartMin, s.locked, tickStep, s.lastStartMin, overshootMin);
      s.lastStartMin = res.startMin;
      s.lastDurationMin = s.initialDurationMin;
      maybeTick(res.startMin);
      setDragState({
        mode: 'move',
        item: s.item,
        startMin: res.startMin,
        durationMin: s.initialDurationMin,
        hasMoved: true,
        skippedLocked: res.skippedLocked,
        blockedInterval: res.clampedAtBoundary ? (res.blockingLocked ?? null) : null,
      });
    } else {
      const rawEndMin = s.initialStartMin + s.rawDurationMin;
      s.rawDurationMin = toMin(toY(rawEndMin) + frameDy) - s.initialStartMin;
      const res = resolveResizeClamped(s.initialStartMin, s.rawDurationMin, s.initialDurationMin, s.locked, tickStep);
      s.lastStartMin = s.initialStartMin;
      s.lastDurationMin = res.durationMin;
      maybeTick(res.durationMin);
      const blockingLocked = res.skippedLocked ? (s.locked.find((l) => l.start > s.initialStartMin) ?? null) : null;
      setDragState({
        mode: 'resize',
        item: s.item,
        startMin: s.initialStartMin,
        durationMin: res.durationMin,
        hasMoved: true,
        skippedLocked: res.skippedLocked,
        blockedInterval: blockingLocked,
      });
    }
  }, []);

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
    try {
      if (el?.hasPointerCapture(s.pointerId)) el.releasePointerCapture(s.pointerId);
    } catch {
      /* ignore */
    }
    setDragState(null);
    if (s.hasMoved) {
      paramsRef.current.onDragEnd?.();
      armSuppressClick();
    }
  }, [armSuppressClick, clearPendingTouch, stopEdgeScroll]);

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
    };
  }, [cancelSession, clearPendingTouch, stopEdgeScroll]);

  const createSession = (
    pointerId: number,
    targetEl: HTMLElement | null,
    clientY: number,
    item: DayTimelinePlacedItem,
    mode: 'move' | 'resize',
    hasMoved: boolean
  ): DragSession => {
    lastTickRef.current = { value: NaN, at: 0 };
    const startMin = ((item.startMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const durationMin = Math.max(MIN_DURATION_MIN, item.durationMin);
    return {
      mode, item, pointerId, targetEl, startClientY: clientY,
      initialStartMin: startMin, initialDurationMin: durationMin,
      lastStartMin: startMin, lastDurationMin: durationMin,
      lastClientY: clientY, rawStartMin: startMin, rawDurationMin: durationMin,
      hasMoved, locked: normalizeLockedIntervals(paramsRef.current.lockedBlocks),
    };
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
        paramsRef.current.onDragStart?.();
        setDragState({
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
      if (Math.hypot(e.clientX - pending.startClientX, e.clientY - pending.startClientY) > LONG_PRESS_SLOP_PX) {
        clearPendingTouch();
      }
      return;
    }
    const s = sessionRef.current;
    if (!s || e.pointerId !== s.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    if (!s.hasMoved && Math.abs(e.clientY - s.startClientY) < 4) return;
    if (!s.hasMoved) {
      s.hasMoved = true;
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
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setDragState(null);
    if (!s.hasMoved) return;
    onDragEnd?.();
    armSuppressClick();
    if (s.lastStartMin !== s.initialStartMin || s.lastDurationMin !== s.initialDurationMin) {
      void onCommitDrag?.(s.item, { startMin: s.lastStartMin, durationMin: s.lastDurationMin });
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

import { useEffect, useRef, useState } from 'react';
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

export const PX_PER_HOUR = 64;
export const PX_PER_MIN = PX_PER_HOUR / 60;

export interface ActiveTimelineDrag {
  mode: 'move' | 'resize';
  item: DayTimelinePlacedItem;
  startMin: number;
  durationMin: number;
  hasMoved: boolean;
  skippedLocked: boolean;
}

/**
 * Light haptic tick per snapped step. Inside the Android APK the native bridge owns haptics
 * (WebView navigator.vibrate shakes erratically there), so only the bridge is used when present.
 */
function pulseTick(): void {
  haptic('tick');
}

export function useTimelineDrag(params: {
  lockedBlocks: DayTimelineLockedBlock[];
  pxPerMin?: number;
  /** The grid's own Y mapper. Pointer Y must go through it, or drags drift across compressed sleep. */
  yScale?: { minToY: (min: number) => number; yToMin: (y: number) => number };
  /** Forces the snap/tick step in minutes (e.g. 1 while a gap is zoomed). Defaults by scale. */
  tickStepMin?: number;
  onCommitDrag?: (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number }
  ) => Promise<void> | void;
  /** Fired once, when a gesture first passes the drag threshold. */
  onDragStart?: () => void;
  /** Fired when a moved gesture ends (drop or cancel). */
  onDragEnd?: () => void;
}) {
  const { lockedBlocks, pxPerMin = PX_PER_MIN, yScale, tickStepMin, onCommitDrag, onDragStart, onDragEnd } = params;
  const toY = yScale ? yScale.minToY : (m: number) => m * pxPerMin;
  const toMin = yScale ? yScale.yToMin : (y: number) => y / pxPerMin;
  const [dragState, setDragState] = useState<ActiveTimelineDrag | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const lastTickRef = useRef({ value: NaN, at: 0 });

  useEffect(() => {
    return () => {
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
    };
  }, []);

  const sessionRef = useRef<{
    mode: 'move' | 'resize';
    item: DayTimelinePlacedItem;
    pointerId: number;
    startClientY: number;
    initialStartMin: number;
    initialDurationMin: number;
    lastStartMin: number;
    lastDurationMin: number;
    /** Last pointer Y seen; per-frame deltas are accumulated against it. */
    lastClientY: number;
    /** Unsnapped start/duration in minutes, accumulated frame by frame at the current scale. */
    rawStartMin: number;
    rawDurationMin: number;
    hasMoved: boolean;
    locked: LockedInterval[];
  } | null>(null);

  const startGesture = (
    e: React.PointerEvent<HTMLElement>,
    item: DayTimelinePlacedItem,
    mode: 'move' | 'resize',
    fromHandle = false
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // On touch devices, card body taps open the sheet; only the dedicated touch-none handle drags directly
    if (mode === 'move' && e.pointerType === 'touch' && !fromHandle) return;

    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    // A new gesture must tick on its first snapped step, even if it starts on the last gesture's bucket.
    lastTickRef.current = { value: NaN, at: 0 };

    const startMin = ((item.startMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const durationMin = Math.max(MIN_DURATION_MIN, item.durationMin);

    sessionRef.current = {
      mode,
      item,
      pointerId: e.pointerId,
      startClientY: e.clientY,
      initialStartMin: startMin,
      initialDurationMin: durationMin,
      lastStartMin: startMin,
      lastDurationMin: durationMin,
      lastClientY: e.clientY,
      rawStartMin: startMin,
      rawDurationMin: durationMin,
      hasMoved: false,
      locked: normalizeLockedIntervals(lockedBlocks),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = sessionRef.current;
    if (!s || e.pointerId !== s.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const dy = e.clientY - s.startClientY;
    if (!s.hasMoved && Math.abs(dy) < 4) return;
    if (!s.hasMoved) onDragStart?.();
    s.hasMoved = true;

    // Per-frame delta at the current scale: the zoom tween changes pxPerMin mid-drag, so a
    // total-dy-from-start mapping would drift; accumulating per frame keeps the finger in sync.
    const frameDy = e.clientY - s.lastClientY;
    s.lastClientY = e.clientY;

    // Step size the user perceives: 1 min while zoomed in, 5 min at normal scale.
    const tickStep = tickStepMin ?? (pxPerMin > PX_PER_MIN ? 1 : 5);
    const maybeTick = (value: number) => {
      const bucket = Math.round(value / tickStep);
      const now = Date.now();
      const last = lastTickRef.current;
      if (bucket === last.value) return;
      lastTickRef.current = { value: bucket, at: now };
      pulseTick();
    };

    if (s.mode === 'move') {
      s.rawStartMin = toMin(toY(s.rawStartMin) + frameDy);
      const res = resolveMoveClamped(s.rawStartMin, s.initialDurationMin, s.initialStartMin, s.locked, tickStep);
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
      });
    } else {
      const rawEndMin = s.initialStartMin + s.rawDurationMin;
      s.rawDurationMin = toMin(toY(rawEndMin) + frameDy) - s.initialStartMin;
      const res = resolveResizeClamped(s.initialStartMin, s.rawDurationMin, s.initialDurationMin, s.locked, tickStep);
      s.lastStartMin = s.initialStartMin;
      s.lastDurationMin = res.durationMin;
      maybeTick(res.durationMin);
      setDragState({
        mode: 'resize',
        item: s.item,
        startMin: s.initialStartMin,
        durationMin: res.durationMin,
        hasMoved: true,
        skippedLocked: res.skippedLocked,
      });
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const s = sessionRef.current;
    if (!s || e.pointerId !== s.pointerId) return;
    sessionRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* ignore */
    }
    setDragState(null);

    if (!s.hasMoved) return;

    onDragEnd?.();
    suppressNextClickRef.current = true;
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current);
    }
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressClickTimerRef.current = null;
      suppressNextClickRef.current = false;
    }, 80);

    if (s.lastStartMin !== s.initialStartMin || s.lastDurationMin !== s.initialDurationMin) {
      void onCommitDrag?.(s.item, {
        startMin: s.lastStartMin,
        durationMin: s.lastDurationMin,
      });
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

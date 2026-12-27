import { resolveMoveClamped, type LockedInterval } from './timelineCollision';
import { resolveResizeClamped, type DragMode } from '../../engines/rhythm/resizeClamp';
import type { ActiveTimelineDrag, DragSession } from './timelineDragTypes';
import { magnetToEdges } from './dragMagnet';

export const PX_PER_HOUR = 64;
export const PX_PER_MIN = PX_PER_HOUR / 60;
export const LONG_PRESS_MS = 220;
export const LONG_PRESS_SLOP_PX = 8;
export const SNAP_STEP_MIN = 5;
export const DRAG_START_THRESHOLD_PX = 4;

export type TimelineYScale = {
  minToY: (min: number) => number;
  yToMin: (y: number) => number;
};

export type TimelineDropCommit = {
  startMin: number;
  durationMin: number;
  mode: DragMode;
};

export function isSameDragPreview(prev: ActiveTimelineDrag | null, next: ActiveTimelineDrag): boolean {
  return Boolean(
    prev &&
      prev.startMin === next.startMin &&
      prev.durationMin === next.durationMin &&
      prev.blockedInterval?.start === next.blockedInterval?.start &&
      prev.blockedInterval?.end === next.blockedInterval?.end
  );
}

export function didEnterNewBlockedInterval(prev: ActiveTimelineDrag | null, next: ActiveTimelineDrag): boolean {
  return Boolean(
    next.blockedInterval &&
      (prev?.blockedInterval?.start !== next.blockedInterval.start ||
        prev?.blockedInterval?.end !== next.blockedInterval.end)
  );
}

export function computeSnapBucket(value: number, step = SNAP_STEP_MIN): number {
  return Math.round(value / step);
}

export function exceededLongPressSlop(startX: number, startY: number, clientX: number, clientY: number): boolean {
  return Math.hypot(clientX - startX, clientY - startY) > LONG_PRESS_SLOP_PX;
}

export function exceededDragThreshold(startClientY: number, clientY: number): boolean {
  return Math.abs(clientY - startClientY) >= DRAG_START_THRESHOLD_PX;
}

export function stepDragFrame(
  s: DragSession,
  frameDy: number,
  scale: number,
  yScale?: TimelineYScale
): { preview: ActiveTimelineDrag; tickValue: number } {
  const toY = yScale ? yScale.minToY : (m: number) => m * scale;
  const toMin = yScale ? yScale.yToMin : (y: number) => y / scale;

  if (s.mode === 'move') {
    s.rawStartMin = toMin(toY(s.rawStartMin) + frameDy);
    const localScale = Math.abs(toY(s.lastStartMin + 1) - toY(s.lastStartMin)) || scale;
    const overshootMin = Math.max(2, Math.min(15, Math.round(16 / Math.max(0.1, localScale))));
    let res = resolveMoveClamped(
      s.rawStartMin,
      s.initialDurationMin,
      s.initialStartMin,
      s.locked,
      SNAP_STEP_MIN,
      s.lastStartMin,
      overshootMin
    );
    if (!res.clampedAtBoundary && !res.noSlot) {
      const cand = magnetToEdges(s.rawStartMin, s.initialDurationMin, s.edges, overshootMin);
      if (cand !== null) {
        const exact = resolveMoveClamped(cand, s.initialDurationMin, s.initialStartMin, s.locked, 1, cand, 0);
        if (!exact.noSlot && exact.startMin === cand) res = exact;
      }
    }
    s.lastStartMin = res.startMin;
    s.lastDurationMin = s.initialDurationMin;
    return {
      tickValue: res.startMin,
      preview: {
        mode: 'move',
        item: s.item,
        startMin: res.startMin,
        durationMin: s.initialDurationMin,
        hasMoved: true,
        skippedLocked: res.skippedLocked,
        blockedInterval: res.clampedAtBoundary ? (res.blockingLocked ?? null) : null,
      },
    };
  }

  const rawEndMin = s.initialStartMin + s.rawDurationMin;
  s.rawDurationMin = toMin(toY(rawEndMin) + frameDy) - s.initialStartMin;
  const res = resolveResizeClamped(
    s.initialStartMin,
    s.rawDurationMin,
    s.initialDurationMin,
    s.locked,
    SNAP_STEP_MIN,
    s.minDurationMin
  );
  s.lastStartMin = s.initialStartMin;
  s.lastDurationMin = res.durationMin;
  return {
    tickValue: res.durationMin,
    preview: {
      mode: 'resize',
      item: s.item,
      startMin: s.initialStartMin,
      durationMin: res.durationMin,
      hasMoved: true,
      skippedLocked: res.skippedLocked,
      blockedInterval: res.wall,
    },
  };
}

// A sync may change the walls mid-drag, so clamp the drop again. Step 1 keeps exact wall-edge minutes.
// Returns null when the drop has no legal place left.
export function revalidateDragDrop(s: DragSession, walls: LockedInterval[]): TimelineDropCommit | null {
  if (s.mode === 'move') {
    const res = resolveMoveClamped(s.lastStartMin, s.lastDurationMin, s.initialStartMin, walls, 1, s.lastStartMin, 0);
    return res.noSlot ? null : { startMin: res.startMin, durationMin: s.lastDurationMin, mode: s.mode };
  }
  if (walls.some((w) => s.initialStartMin >= w.start && s.initialStartMin < w.end)) return null;
  const res = resolveResizeClamped(s.initialStartMin, s.lastDurationMin, s.initialDurationMin, walls, 1, s.minDurationMin);
  return { startMin: s.initialStartMin, durationMin: res.durationMin, mode: s.mode };
}

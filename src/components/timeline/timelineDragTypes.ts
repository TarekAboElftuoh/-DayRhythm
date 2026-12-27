import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { dragLength, minResizeLength } from '../../engines/rhythm/resizeClamp';
import type { LockedInterval } from './timelineCollision';

export interface ActiveTimelineDrag {
  mode: 'move' | 'resize';
  item: DayTimelinePlacedItem;
  startMin: number;
  durationMin: number;
  hasMoved: boolean;
  skippedLocked: boolean;
  blockedInterval: LockedInterval | null;
}

export interface DragSession {
  mode: 'move' | 'resize';
  item: DayTimelinePlacedItem;
  pointerId: number;
  targetEl: HTMLElement | null;
  startClientY: number;
  initialStartMin: number;
  initialDurationMin: number;
  lastStartMin: number;
  lastDurationMin: number;
  /** The shortest a resize may go: a 1-min habit stays 1 min. */
  minDurationMin: number;
  lastClientY: number;
  rawStartMin: number;
  rawDurationMin: number;
  hasMoved: boolean;
  locked: LockedInterval[];
  edges: readonly number[];
}

export function createDragSession(
  pointerId: number,
  targetEl: HTMLElement | null,
  clientY: number,
  item: DayTimelinePlacedItem,
  mode: 'move' | 'resize',
  hasMoved: boolean,
  locked: LockedInterval[],
  edges: readonly number[] = []
): DragSession {
  const startMin = ((item.startMin % 1440) + 1440) % 1440;
  const durationMin = dragLength(item);
  return {
    mode, item, pointerId, targetEl, startClientY: clientY,
    initialStartMin: startMin, initialDurationMin: durationMin, minDurationMin: minResizeLength(item),
    lastStartMin: startMin, lastDurationMin: durationMin,
    lastClientY: clientY, rawStartMin: startMin, rawDurationMin: durationMin,
    hasMoved, locked, edges,
  };
}

export interface PendingTouchHold {
  pointerId: number;
  target: HTMLElement;
  startClientX: number;
  startClientY: number;
  timerId: number;
}

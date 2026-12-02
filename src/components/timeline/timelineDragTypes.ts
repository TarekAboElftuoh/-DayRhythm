import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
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
  lastClientY: number;
  rawStartMin: number;
  rawDurationMin: number;
  hasMoved: boolean;
  locked: LockedInterval[];
}

export interface PendingTouchHold {
  pointerId: number;
  target: HTMLElement;
  startClientX: number;
  startClientY: number;
  timerId: number;
}

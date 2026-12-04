/**
 * Exact hard stops for timeline drags. A resize stops on the very minute of the next wall and its start never
 * moves; a commit keeps exact minutes.
 */
import {
  MAX_DURATION_MIN, MIN_DURATION_MIN, MINUTES_PER_DAY, type LockedInterval,
} from '../../components/timeline/timelineCollision';
import type { DayTimelinePlacedItem } from './timelineTypes';

export type DragMode = 'move' | 'resize';

export interface ResizeClampResult {
  durationMin: number;
  skippedLocked: boolean;
  /** The wall the resize stopped on, for the boundary flash. */
  wall: LockedInterval | null;
}

export function resolveResizeClamped(
  startMin: number,
  rawDuration: number,
  initialDurationMin: number,
  locked: LockedInterval[],
  stepMin = 5,
  minDurationMin = MIN_DURATION_MIN
): ResizeClampResult {
  if (locked.some((l) => startMin >= l.start && startMin < l.end)) {
    return { durationMin: initialDurationMin, skippedLocked: false, wall: null };
  }
  const next = locked.find((l) => l.start > startMin) ?? null;
  const maxDur = Math.min(MAX_DURATION_MIN, (next ? next.start : MINUTES_PER_DAY) - startMin);
  const snapped = Math.round(rawDuration / stepMin) * stepMin;
  if (rawDuration > maxDur || snapped > maxDur) return { durationMin: maxDur, skippedLocked: true, wall: next };
  return { durationMin: Math.max(Math.min(minDurationMin, maxDur), snapped), skippedLocked: false, wall: null };
}

type DragItem = Pick<DayTimelinePlacedItem, 'id' | 'kind' | 'durationMin' | 'startMin' | 'dayTaskId' | 'habit'>;

/** The length a drag works with: a reminder is held as 1 minute, a point day task as 5. */
export function dragLength(item: DragItem): number {
  if (item.habit?.reminderOnly) return 1;
  if (item.dayTaskId && item.durationMin === 0) return MIN_DURATION_MIN;
  return Math.max(1, item.durationMin);
}

/** Habits may be as short as they already are (down to 1 min); everything else keeps the 5-min floor. */
export const minResizeLength = (item: DragItem): number =>
  item.kind === 'habit' ? Math.min(MIN_DURATION_MIN, dragLength(item)) : MIN_DURATION_MIN;

/** What a save writes: exact whole minutes, and whether it moved the start or only the length. */
export function exactSlot(
  item: DragItem,
  next: { startMin: number; durationMin: number; mode?: DragMode }
): { startMin: number; durationMin: number; mode: DragMode } {
  const startMin = ((Math.round(next.startMin) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const durationMin = item.dayTaskId && next.durationMin === 0 ? 0 : Math.max(1, Math.round(next.durationMin));
  // An unplaced item has no slot yet, so giving it one is always a move.
  const moved = item.id.startsWith('unplaced_') || startMin !== item.startMin;
  return { startMin, durationMin, mode: next.mode ?? (moved ? 'move' : 'resize') };
}

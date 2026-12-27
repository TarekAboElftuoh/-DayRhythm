import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { POINT_TASK_SPAN_MIN } from '../../engines/rhythm/dayTaskPlacement';
import { isReminderItem } from '../../engines/rhythm/reminderPins';
import { MINUTES_PER_DAY } from './timelineCollision';
import { isBackgroundTimelineItem } from './types';

/** Edges of active cards other than the dragged card. */
export function edgesOf(placed: readonly DayTimelinePlacedItem[], dragId: string): number[] {
  const edges = new Set<number>();
  for (const item of placed) {
    if (item.id === dragId || isBackgroundTimelineItem(item) || isReminderItem(item)) continue;
    const start = ((item.startMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const end = start + (item.durationMin || POINT_TASK_SPAN_MIN);
    edges.add(start);
    edges.add(end > MINUTES_PER_DAY ? end % MINUTES_PER_DAY : end);
  }
  return [...edges];
}

/** Nearest start that puts either end of the dragged card on a neighbour's edge. */
export function magnetToEdges(rawStart: number, dur: number, edges: readonly number[], radiusMin: number): number | null {
  let best: number | null = null;
  let bestDistance = radiusMin;
  for (const edge of edges) {
    for (const start of [edge, edge - dur]) {
      const distance = Math.abs(rawStart - start);
      if (distance < bestDistance || (distance === bestDistance && (best === null || start < best))) {
        best = start;
        bestDistance = distance;
      }
    }
  }
  return best;
}

import type { ScheduleBlock } from '../../types/dayrhythm';

/**
 * The "Up Next" item. Timed items beat all-day events; a habit wins only when it starts earlier.
 * `remaining` is already filtered and ordered by the biological day, so its order is kept.
 */
export function pickNextBlock(
  remaining: ScheduleBlock[],
  habitBlocks: ScheduleBlock[],
  nowMin: number
): ScheduleBlock | null {
  const timed = remaining.find((b) => !b.isAllDay) ?? null;
  const habit = habitBlocks
    .filter((b) => b.startMin + Math.max(1, b.durationMin) > nowMin)
    .sort((a, b) => a.startMin - b.startMin)[0];
  if (habit && (!timed || habit.startMin < timed.startMin)) return habit;
  return timed ?? remaining.find((b) => b.isAllDay) ?? null;
}

import type { DynamicHabit } from '../../types/dayrhythm';

/** Undo of a move: the schedule the habit had before it, so a flexible one does not stay pinned to its old minute. */
export function habitRestorePatch(habit: DynamicHabit) {
  const { title, status, anchor, durationMin, daysOfWeek, skipOnFasting, fixedTime24, magnet, dailyOverrides = {} } = habit;
  return { title, status, anchor, durationMin, daysOfWeek, skipOnFasting, fixedTime24, magnet, dailyOverrides };
}

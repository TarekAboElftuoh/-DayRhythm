import type { ScheduleBlock, TravelState } from '../../types/dayrhythm';

export function applyTravelMatrix(
  blocks: ScheduleBlock[],
  travel: TravelState
): ScheduleBlock[] {
  if (!travel.active) return blocks;

  const deferCalendar = travel.deferredCategories?.includes('calendar') ?? false;
  const deferTasks = travel.deferredCategories?.includes('tasks') ?? false;

  const pausedHabits = new Set(travel.deferredHabitIds ?? []);

  return blocks.map((b) => {
    if (b.isAnchor || b.travelGroup === 'ANCHOR') {
      return b;
    }
    // Habits follow only their own pause list, never the Google Tasks or work-task rules.
    if (b.id.startsWith('habit_')) {
      const paused = pausedHabits.has(b.id.slice('habit_'.length));
      return { ...b, reflowStatus: paused ? 'postponed_travel' : undefined };
    }
    if (b.source === 'google_calendar') {
      return {
        ...b,
        reflowStatus: deferCalendar ? 'postponed_travel' : undefined,
      };
    }
    if (deferTasks && b.travelGroup !== 'C_PORTABLE') {
      return {
        ...b,
        reflowStatus: 'postponed_travel',
      };
    }
    if (b.travelGroup === 'C_PORTABLE') {
      return b;
    }
    if (b.travelGroup === 'A_FIXED') {
      const postponed = travel.postponedTaskIds.includes(b.id) || b.isFridayRitual;
      return {
        ...b,
        reflowStatus: postponed ? 'postponed_travel' : undefined,
      };
    }
    if (b.travelGroup === 'B_WORK') {
      const enabled = travel.enabledWorkTaskIds.includes(b.id);
      return {
        ...b,
        reflowStatus: enabled ? undefined : 'postponed_travel',
      };
    }
    return b;
  });
}

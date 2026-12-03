/** Flexible habits added today never start before now. Shared by the list and the grid so they agree. */
import type { DailyRhythmPlan, DynamicHabit, FreeWindow, PrayerTimeItem } from '../../types/dayrhythm';
import { getDateIsoInTimeZone } from '../prayerEngine';
import { getFreeWindowPeriodLabelAr } from './freeWindows';
import { parseHabitFixedMin } from './habitSchedule';

export function isFlexibleAddedToday(
  habit: DynamicHabit,
  todayIso: string,
  timeZone: string,
  nowMin: number | undefined
): boolean {
  if (nowMin === undefined || habit.status !== 'active' || habit.anchor !== 'any-free-slot') return false;
  if (habit.magnet || parseHabitFixedMin(habit) !== null || habit.completedDates.includes(todayIso)) return false;
  const ov = habit.dailyOverrides?.[todayIso];
  if (ov?.unplaced || typeof ov?.startMin === 'number') return false;
  // No createdAt field: app-made ids are `hab_<base36 ms>_xxxx`. Any other id counts as not new.
  const createdMs = parseInt(/^hab_([0-9a-z]{8,9})(?:_|$)/.exec(habit.id)?.[1] ?? '', 36);
  return createdMs > 1.5e12 && createdMs < 4e12 && getDateIsoInTimeZone(timeZone, new Date(createdMs)) === todayIso;
}

/**
 * Cuts free time before now, in place. Returns the range of the window that had to be cut: a start
 * inside it moves forward with the clock (null when no window was cut).
 */
export function trimWindowsBeforeNow(
  windows: FreeWindow[],
  nowMin: number,
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan
): [number, number] | null {
  const floor = Math.ceil(nowMin / 5) * 5;
  let cut: [number, number] | null = null;
  const next: FreeWindow[] = [];
  for (const w of windows) {
    if (w.startMin >= nowMin) {
      next.push(w);
    } else if (w.endMin > floor) {
      cut = [floor, w.endMin];
      next.push({ startMin: floor, endMin: w.endMin, durationMin: w.endMin - floor, label: getFreeWindowPeriodLabelAr(floor, prayers, plan) });
    }
  }
  windows.splice(0, windows.length, ...next);
  return cut;
}

/**
 * Flexible habits added today are pinned at or after the time they were added (rounded up to 5 min),
 * so they never start before they existed and never move with the clock. Shared by list and grid.
 */
import type { DailyRhythmPlan, DynamicHabit, FreeWindow, PrayerTimeItem } from '../../types/dayrhythm';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../prayerEngine';
import { getFreeWindowPeriodLabelAr } from './freeWindows';
import { parseHabitFixedMin } from './habitSchedule';

/** Earliest start for a flexible habit added on `todayIso`; null for every other habit. */
function addedTodayFloorMin(habit: DynamicHabit, todayIso: string, timeZone: string): number | null {
  if (habit.status !== 'active' || habit.anchor !== 'any-free-slot') return null;
  if (habit.magnet || parseHabitFixedMin(habit) !== null || habit.completedDates.includes(todayIso)) return null;
  const ov = habit.dailyOverrides?.[todayIso];
  if (ov?.unplaced || typeof ov?.startMin === 'number') return null;
  // No createdAt field: app-made ids are `hab_<base36 ms>_xxxx`. Any other id counts as not new.
  const createdMs = parseInt(/^hab_([0-9a-z]{8,9})(?:_|$)/.exec(habit.id)?.[1] ?? '', 36);
  if (!(createdMs > 1.5e12 && createdMs < 4e12)) return null;
  const created = new Date(createdMs);
  if (getDateIsoInTimeZone(timeZone, created) !== todayIso) return null;
  return Math.ceil(getNowMinutesInTimeZone(timeZone, created) / 5) * 5;
}

/** The pinned habits with their floors, earliest added first (the order they claim free time). */
export function flexibleAddedToday(habits: DynamicHabit[], todayIso: string, timeZone: string): Map<DynamicHabit, number> {
  const found: Array<[DynamicHabit, number]> = [];
  for (const habit of habits) {
    const floor = addedTodayFloorMin(habit, todayIso, timeZone);
    if (floor !== null) found.push([habit, floor]);
  }
  return new Map(found.sort((a, b) => a[1] - b[1]));
}

/** Cuts free time before `floorMin`, in place. */
export function trimWindowsBefore(windows: FreeWindow[], floorMin: number, prayers: PrayerTimeItem[], plan: DailyRhythmPlan): void {
  const next: FreeWindow[] = [];
  for (const w of windows) {
    if (w.startMin >= floorMin) next.push(w);
    else if (w.endMin > floorMin) {
      next.push({ startMin: floorMin, endMin: w.endMin, durationMin: w.endMin - floorMin, label: getFreeWindowPeriodLabelAr(floorMin, prayers, plan) });
    }
  }
  windows.splice(0, windows.length, ...next);
}

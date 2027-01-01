/** Which day a ticked repeating task counts for. Until wake-up the night still belongs to yesterday (owner's choice). */
import type { DayTask } from '../../types/rhythm/dayTask';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { addDaysIso, phaseDay, spawnNextInstance } from './dayTaskRecurrence';

export interface DayClock { todayIso: string; nowMin: number; wakeMin: number }

/** Only work left from before today: today's own instance, ticked early, is today's. */
function isLeftOver(t: DayTask, todayIso: string): boolean {
  const planned = t.dueDate ?? phaseDay(t) ?? t.scheduledDate;
  return !planned || planned < todayIso || Boolean(t.rolledOver && !t.dueDate);
}

/** The row to keep for a task just ticked, and the next instance if it repeats. */
export function completeRepeating(ticked: DayTask, all: readonly DayTask[], clock: DayClock, now: number): { done: DayTask; next: DayTask | null } {
  const { todayIso, nowMin, wakeMin } = clock;
  const lastNight = Boolean(ticked.recurrence) && nowMin < wakeMin && isLeftOver(ticked, todayIso);
  if (!lastNight) return { done: ticked, next: spawnNextInstance(ticked, all, todayIso, now) };
  const day = addDaysIso(todayIso, -1);
  const planned = phaseDay(ticked);
  return {
    // Back on last night's date, so today's list and grid show only today's instance.
    done: {
      ...ticked,
      ...(ticked.scheduledDate && { scheduledDate: day }),
      ...(planned && { seriesPhase: { date: planned, movedTo: day } }),
    },
    next: spawnNextInstance(ticked, all, day, now),
  };
}

/** Day a completion is counted on. `completedAt` keeps the real minute. */
export function completedOnIso(t: DayTask, timeZone: string): string | undefined {
  if (t.completedAt === undefined) return t.scheduledDate;
  const at = getDateIsoInTimeZone(timeZone, new Date(t.completedAt));
  return t.recurrence && t.scheduledDate === addDaysIso(at, -1) ? t.scheduledDate : at;
}

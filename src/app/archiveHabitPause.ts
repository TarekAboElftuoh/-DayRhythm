import type { DynamicHabit } from '../types/rhythm/habits';
import type { HabitPause } from '../types/rhythm/waveOne';
import { applyHabitDayAction } from '../engines/rhythm/habitPause';

/** Before a pause ends or changes, its past days are saved as skipped, or they would turn into misses. */
export function archiveReplacedPause(
  habits: DynamicHabit[], todayIso: string, old: HabitPause | null | undefined, next: HabitPause | null | undefined,
): DynamicHabit[] {
  if (!old || JSON.stringify(old) === JSON.stringify(next ?? null)) return habits;
  return habits.map((h) => applyHabitDayAction(h, todayIso, { kind: 'archive-pause', pause: old }));
}

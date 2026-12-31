/** The seven day chips under "يومي" / "أسبوعي": one tap turns a day off or on. */
import type { HabitCadence } from '../../types/dayrhythm';

import { weekdayOfIso } from '../prayer/prayerWindows';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** Days shown lit. Daily lights all seven. */
export const litDays = (cadence: HabitCadence, daysOfWeek: ReadonlyArray<number>): number[] =>
  cadence === 'daily' ? ALL_DAYS : [...daysOfWeek];

/** Days after choosing a cadence. Weekly with no day chosen would mean every day, so it starts on today's. */
export const daysForCadence = (cadence: HabitCadence, daysOfWeek: number[], todayIso: string): number[] =>
  cadence === 'weekly' && daysOfWeek.length === 0 ? [weekdayOfIso(todayIso) ?? 0] : daysOfWeek;

/** All seven on = daily; otherwise weekly with the lit days. The last lit day stays lit. */
export function toggleDay(
  cadence: HabitCadence,
  daysOfWeek: ReadonlyArray<number>,
  day: number
): { cadence: HabitCadence; daysOfWeek: number[] } {
  const lit = litDays(cadence, daysOfWeek);
  if (lit.length === 1 && lit[0] === day) return { cadence, daysOfWeek: [...daysOfWeek] };
  const next = lit.includes(day) ? lit.filter((d) => d !== day) : [...lit, day].sort((a, b) => a - b);
  return next.length === ALL_DAYS.length ? { cadence: 'daily', daysOfWeek: [] } : { cadence: 'weekly', daysOfWeek: next };
}

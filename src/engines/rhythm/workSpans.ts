/** Work hours falling inside one calendar day, shared by the sleep solver and free-time search. */
import type { LifeProfile } from '../../types/dayrhythm';
import { parseTime24Minutes } from './parseTime24';

/** The fixed shift as minutes of its start day, or null when work hours are off or unset. */
export function workHoursFor(profile: LifeProfile): { start: number; end: number; overnight: boolean } | null {
  const start = parseTime24Minutes(profile.workStart24 ?? '', -1);
  const end = parseTime24Minutes(profile.workEnd24 ?? '', -1);
  if (!profile.workEnabled || start < 0 || end < 0 || start === end) return null;
  return { start, end, overnight: start > end };
}

export function workSpansFor(profile: LifeProfile, weekday: number | undefined): Array<[number, number]> {
  const hours = workHoursFor(profile);
  if (!hours || weekday === undefined) return [];
  const { start, end, overnight } = hours;
  const spans: Array<[number, number]> = [];
  // A night shift that began yesterday runs into this morning.
  if (overnight && end > 0 && profile.workDays.includes((weekday + 6) % 7)) spans.push([0, end]);
  if (profile.workDays.includes(weekday)) spans.push([start, overnight ? 1440 : end]);
  return spans;
}

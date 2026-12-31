/** Doses planned closer together than the interval the user entered for the medication. */
export const DOSE_SPACING_NOTE_AR = 'أقرب من الفاصل المحدد بين الجرعات';

export interface CloseDosePair { from: number; to: number; gapMin: number }

/** `daily`: the last dose is also measured against tomorrow's first one. Two doses on one minute are a gap of 0. */
export function closeDosePairs(minutes: readonly number[], intervalMin: number | null | undefined, daily: boolean): CloseDosePair[] {
  if (!intervalMin || !Number.isFinite(intervalMin) || intervalMin <= 0 || minutes.length === 0) return [];
  const sorted = [...minutes].sort((a, b) => a - b);
  const next = daily ? [...sorted.slice(1), sorted[0] + 1440] : sorted.slice(1);
  return next
    .map((to, i) => ({ from: sorted[i], to: to % 1440, gapMin: to - sorted[i] }))
    .filter((pair) => pair.gapMin < intervalMin);
}

/** True when some dose day is followed by another one. */
export const hasConsecutiveDays = (daysOfWeek: readonly number[] | undefined): boolean =>
  !daysOfWeek?.length || daysOfWeek.some((day) => daysOfWeek.includes((day + 1) % 7));

/** Pure Settings-draft rules: which fields the user touched, merging, dirtiness, sleep goal. */
import type { LifeProfile } from '../../types/dayrhythm';
import { DEFAULT_CAPACITY_HOURS } from '../rituals/dailyCapacity';

export type TouchedKeys = ReadonlySet<keyof LifeProfile>;

export function changedKeys(prev: LifeProfile, next: LifeProfile): Array<keyof LifeProfile> {
  return (Object.keys(next) as Array<keyof LifeProfile>).filter((k) => next[k] !== prev[k]);
}

/** Cloud updates refresh untouched fields; fields the user edited keep their draft value. */
export function mergeIncomingProfile(draft: LifeProfile, incoming: LifeProfile, touched: TouchedKeys): LifeProfile {
  if (touched.size === 0) return incoming;
  const merged: Record<string, unknown> = { ...incoming };
  for (const key of touched) merged[key] = draft[key];
  return merged as unknown as LifeProfile;
}

/** Dirty only when an edited field really differs from what is saved. */
export function isDraftDirty(draft: LifeProfile, saved: LifeProfile, touched: TouchedKeys): boolean {
  return [...touched].some((k) => JSON.stringify(draft[k]) !== JSON.stringify(saved[k]));
}

export const SLEEP_HOURS_MIN = 4;
export const SLEEP_HOURS_MAX = 12;

const clampSleepHours = (h: number) => Math.min(SLEEP_HOURS_MAX, Math.max(SLEEP_HOURS_MIN, Math.round(h * 2) / 2));

export const sleepHoursOf = (p: LifeProfile): number => clampSleepHours(p.sleepTargetMinutes / 60);

/** The single sleep-goal control writes exactly one field. */
export const applySleepHours = (p: LifeProfile, hours: number): LifeProfile => ({
  ...p,
  sleepTargetMinutes: clampSleepHours(hours) * 60,
});

export const CEILING_HOURS_MIN = 2;
export const CEILING_HOURS_MAX = 16;

/** The daily-ceiling input writes exactly one field, in half hours, 2 to 16. */
export const applyCeilingHours = (p: LifeProfile, hours: number): LifeProfile => ({
  ...p,
  dailyCapacityHours: Number.isFinite(hours)
    ? Math.min(CEILING_HOURS_MAX, Math.max(CEILING_HOURS_MIN, Math.round(hours * 2) / 2))
    : DEFAULT_CAPACITY_HOURS,
});

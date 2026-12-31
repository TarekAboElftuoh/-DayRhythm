/** Pure Settings-draft rules: which fields the user touched, merging, dirtiness, sleep goal. */
import type { LifeProfile } from '../../types/dayrhythm';
import { NUMERIC_FIELD_BOUNDS, clampNumericProfileField, type NumericProfileKey } from './types';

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

/** What Save writes. Only edited numbers are brought into the form's range: a value set elsewhere stays as it was. */
export function committedProfile(draft: LifeProfile, touched: TouchedKeys): LifeProfile {
  const next: LifeProfile = {
    ...draft,
    sleepStrategy: draft.sleepStrategy || 'night_only_strict',
    sanctuarySilenceMode: draft.sanctuarySilenceMode ?? 'silent_inbox',
  };
  for (const key of Object.keys(NUMERIC_FIELD_BOUNDS) as NumericProfileKey[]) {
    if (touched.has(key) || !Number.isFinite(next[key])) next[key] = clampNumericProfileField(key, next[key]);
  }
  return next;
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

import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { computeDailyRhythmPlan } from '../../rhythm/dailyPlan';
import { calculateEgyptianPrayerTimes } from '../../prayer/astronomy';
import { weekdayOfIso } from '../../prayer/prayerWindows';
import { addDaysIso } from '../../hydration/hydrationDays';
import type { DayTask, LifeProfile } from '../../../types/dayrhythm';

export const TZ = 'Africa/Cairo';
export const CAIRO = {
  id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: TZ,
};

export const prayersOn = (iso: string) => calculateEgyptianPrayerTimes(CAIRO, new Date(`${iso}T12:00:00Z`), 3);

export function dayOf(iso: string, patch: Partial<LifeProfile> = {}) {
  const profile: LifeProfile = { ...DEFAULT_LIFE_PROFILE, currentTimeZone: TZ, ...patch };
  const tomorrowIso = addDaysIso(iso, 1);
  const prayers = prayersOn(iso);
  const plan = computeDailyRhythmPlan(profile, prayers, {
    todayIso: iso,
    tomorrowIso,
    todayWeekday: weekdayOfIso(iso)!,
    tomorrowWeekday: weekdayOfIso(tomorrowIso)!,
    timeZone: TZ,
    yesterdayPrayers: prayersOn(addDaysIso(iso, -1)),
    tomorrowPrayers: prayersOn(tomorrowIso),
  });
  return { iso, profile, prayers, plan, weekday: weekdayOfIso(iso)! };
}

export const task = (id: string, patch: Partial<DayTask> = {}): DayTask => ({
  id, title: id, completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1, ...patch,
});

/** Deterministic PRNG for edit chains. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

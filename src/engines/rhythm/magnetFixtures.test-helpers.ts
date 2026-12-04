// Shared test day: Tuesday 2026-12-01, Dhuhr 12:00, 5-min guard before every adhan.
import type { DailyRhythmPlan, DynamicHabit, HabitMagnet, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { computeDailySunlightSessions } from '../sunlightEngine';
import { DEFAULT_LIFE_PROFILE } from './constants';

export const ISO = '2026-12-01';
const prayer = (id: string, adhanMinutes: number) =>
  ({ id, adhanMinutes, isObligatory: id !== 'sunrise', nameAr: id }) as unknown as PrayerTimeItem;
export const prayers = [
  prayer('fajr', 270), prayer('sunrise', 360), prayer('dhuhr', 720),
  prayer('asr', 915), prayer('maghrib', 1080), prayer('isha', 1170),
];
export const plan = {
  wakeMin: 300, dayStartMin: 300, bedtimeMin: 1380, coreNightSleepMin: 360, sunriseMin: 360, maghribMin: 1080,
  qailulahStartMin: null, qailulahDurationMin: 0, isFastingToday: false, weekday: 2,
} as unknown as DailyRhythmPlan;
export const profile: LifeProfile = {
  ...DEFAULT_LIFE_PROFILE,
  adhanLeadMinutes: 0,
  prayerDurations: { fajr: 40, dhuhr: 20, asr: 20, maghrib: 20, isha: 20, jumuah: 50 },
};
export const sunSessions = computeDailySunlightSessions(prayers, null);

export const linked = (
  id: string, period: HabitMagnet['period'], edge: HabitMagnet['edge'], extra: Partial<DynamicHabit> = {}
): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'duha', durationMin: 15, completedDates: [], magnet: { period, edge }, ...extra,
});

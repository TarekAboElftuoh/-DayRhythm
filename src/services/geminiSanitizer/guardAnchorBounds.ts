import { prayerPreBuffer } from '../../engines/prayer/prayerGuard';
import { FRIDAY_WEEKDAY, resolvePrayerWindow } from '../../engines/prayer/prayerWindows';
import { dayDawnMin, pushPastDawnBlocks } from '../../engines/rhythm/dawnGuard';
import { dayBedtime } from '../../engines/rhythm/sleepHabitWindow';
import { getSunAnchorWindow, isSunAnchor, isSunEndAnchor } from '../../engines/rhythm/sunAnchors';
import type { DailyRhythmPlan, DynamicHabitAnchor, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';

/** The minutes of today a habit period covers, for checking a proposed habit. */
export function getAnchorBoundsForGuard(
  anchor: DynamicHabitAnchor,
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  profile: LifeProfile
): { start: number; end: number } | null {
  if (anchor === 'any-free-slot') return null;
  const fajr = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const sunrise = prayers.find((p) => p.id === 'sunrise')?.adhanMinutes ?? plan.sunriseMin;
  const dhuhr = prayers.find((p) => p.id === 'dhuhr')?.adhanMinutes ?? 12 * 60;
  const asr = prayers.find((p) => p.id === 'asr')?.adhanMinutes ?? 15 * 60 + 15;
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? plan.maghribMin;
  const isha = prayers.find((p) => p.id === 'isha')?.adhanMinutes ?? 19 * 60 + 30;
  const pre = prayerPreBuffer(profile);
  const endOf = (id: PrayerTimeItem['id'], adhanMinutes: number, next?: number) =>
    resolvePrayerWindow({ id, adhanMinutes }, profile, plan.weekday === FRIDAY_WEEKDAY, next).endMin;
  const dhuhrEnd = endOf('dhuhr', dhuhr, asr);
  const asrEnd = endOf('asr', asr, maghrib);
  const bed = dayBedtime(plan);

  if (isSunAnchor(anchor) || isSunEndAnchor(anchor)) {
    const w = getSunAnchorWindow(anchor, { sunrise, dhuhr, asr, maghrib, preBuffer: pre, postBuffer: dhuhrEnd - dhuhr, dhuhrEnd, asrEnd });
    return { start: w.start, end: w.end };
  }

  switch (anchor) {
    case 'after-wake': {
      const start = pushPastDawnBlocks(dayDawnMin(plan), 15, prayers, plan, profile);
      return { start, end: start + 90 };
    }
    case 'before-sleep':
      return { start: Math.max(plan.wakeMin, bed - 60), end: bed - 5 };
    case 'after-fajr':
      return { start: endOf('fajr', fajr, dhuhr), end: sunrise };
    case 'sunrise-light':
      return { start: sunrise + 15, end: Math.min(dhuhr - pre, sunrise + 75) };
    case 'duha':
      return { start: sunrise + 30, end: dhuhr - pre };
    case 'after-dhuhr':
      return { start: dhuhrEnd, end: asr - pre };
    case 'after-asr':
      return { start: asrEnd, end: maghrib - pre };
    case 'pre-maghrib':
      return { start: Math.max(asrEnd, maghrib - 75), end: maghrib - pre };
    case 'after-maghrib':
      return { start: endOf('maghrib', maghrib, isha), end: isha - pre };
    case 'after-isha':
      return { start: endOf('isha', isha), end: bed };
  }
}

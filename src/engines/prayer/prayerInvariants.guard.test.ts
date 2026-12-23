import { describe, expect, it } from 'vitest';
import { calculateEgyptianPrayerTimes } from './astronomy';
import { HOME_LOCATION, PRESET_LOCATIONS } from './locations';
import {
  describePrayerDurationsAr,
  isPrayerDayUsableForLinks,
  PRAYER_DURATION_LABELS_AR,
  PRAYER_DURATION_RANGES,
  resolvePrayerWindows,
  sanitizePrayerDurations,
} from './prayerWindows';
import { DEFAULT_LIFE_PROFILE } from '../rhythm/constants';
import { validateAndNormalizeSettingsPatch } from '../../utils/settingsPatchValidator';

describe('adhanMinutes & prayerDurations guard invariants', () => {
  it('locks PRAYER_DURATION_RANGES defaults and bounds', () => {
    expect(PRAYER_DURATION_RANGES).toEqual({
      fajr: { def: 40, min: 30, max: 50 },
      dhuhr: { def: 20, min: 20, max: 30 },
      asr: { def: 20, min: 20, max: 30 },
      maghrib: { def: 20, min: 20, max: 30 },
      isha: { def: 20, min: 20, max: 30 },
      jumuah: { def: 50, min: 40, max: 60 },
    });
    expect(PRAYER_DURATION_LABELS_AR).toEqual({
      fajr: 'الفجر',
      dhuhr: 'الظهر',
      asr: 'العصر',
      maghrib: 'المغرب',
      isha: 'العشاء',
      jumuah: 'الجمعة',
    });
  });

  it('locks legacy silence defaults in DEFAULT_LIFE_PROFILE and sanitizePrayerDurations', () => {
    expect(DEFAULT_LIFE_PROFILE.prayerSilenceMinutes).toBe(20);
    expect(DEFAULT_LIFE_PROFILE.fajrSilenceMinutes).toBe(40);
    expect(DEFAULT_LIFE_PROFILE.adhanLeadMinutes).toBe(0);

    expect(sanitizePrayerDurations(DEFAULT_LIFE_PROFILE)).toEqual({
      fajr: 40,
      dhuhr: 20,
      asr: 20,
      maghrib: 20,
      isha: 20,
      jumuah: 50,
    });
    expect(describePrayerDurationsAr(DEFAULT_LIFE_PROFILE)).toContain('الفجر[fajr] 40 د (30–50)');
  });

  it('preserves prayer order and valid adhanMinutes across seasons and locations', () => {
    const locations = [
      HOME_LOCATION,
      ...PRESET_LOCATIONS.slice(0, 4),
      { id: 'london', nameAr: 'لندن', nameEn: 'London', lat: 51.5074, lng: -0.1278, tzOffsetHours: 0, timeZone: 'Europe/London' },
    ];
    const dates = [new Date('2026-01-15T12:00:00Z'), new Date('2026-06-21T12:00:00Z')];

    for (const loc of locations) {
      for (const dt of dates) {
        const list = calculateEgyptianPrayerTimes(loc, dt, 0);
        expect(list.map((p) => p.id)).toEqual(['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha']);
        expect(list.map((p) => p.isObligatory)).toEqual([true, false, true, true, true, true]);
        for (const p of list) {
          expect(p.adhanMinutes).toBeGreaterThanOrEqual(0);
          expect(p.adhanMinutes).toBeLessThan(1440);
          expect(p.alarmMinutes).toBe(p.adhanMinutes);
        }
        expect(isPrayerDayUsableForLinks(list)).toBe(true);
      }
    }
  });

  it('applies lead time safely without shifting adhanMinutes', () => {
    const dt = new Date('2026-04-10T12:00:00Z');
    const exact = calculateEgyptianPrayerTimes(HOME_LOCATION, dt, 0);
    const led = calculateEgyptianPrayerTimes(HOME_LOCATION, dt, 10);

    exact.forEach((p, idx) => {
      expect(led[idx].adhanMinutes).toBe(p.adhanMinutes);
      if (p.isObligatory) {
        expect(led[idx].alarmMinutes).toBe((p.adhanMinutes - 10 + 1440) % 1440);
      } else {
        expect(led[idx].alarmMinutes).toBe(p.adhanMinutes);
      }
    });

    const fridayWindows = resolvePrayerWindows(exact, DEFAULT_LIFE_PROFILE, 5);
    expect(fridayWindows.find((w) => w.prayer.id === 'dhuhr')?.durationMin).toBe(50);
    expect(fridayWindows.find((w) => w.prayer.id === 'fajr')?.durationMin).toBe(40);
  });

  it('blocks assistant settingsPatch from changing prayer durations', () => {
    const patches = [
      { prayerDurations: { fajr: 10, dhuhr: 99, jumuah: 55 } },
      { prayerSilenceMinutes: 120 },
      { fajrSilenceMinutes: 30 },
    ];
    for (const patch of patches) {
      const res = validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE, patch);
      expect(res.blockedKeys).toEqual(Object.keys(patch));
      expect(res.profilePatch).toEqual({});
      expect(res.normalizedPatch).toEqual({});
      expect(res.hasChanges).toBe(false);
      expect(res.affectsAlarms).toBe(false);
    }
  });
});

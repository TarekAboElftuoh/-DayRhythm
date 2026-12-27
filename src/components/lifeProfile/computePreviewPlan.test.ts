import { describe, expect, it } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../../engines/rhythm/constants';
import { computeDailyRhythmPlan } from '../../engines/lifeRhythmEngine';
import {
  calculateEgyptianPrayerTimes,
  getDateIsoInTimeZone,
  getTimeZoneUtcOffsetHours,
  getWeekdayInTimeZone,
} from '../../engines/prayerEngine';
import { sleepContextFor } from '../../app/sleepContext';
import { computeProfilePreviewPlan } from './computePreviewPlan';

function livePlanFor(
  profile: typeof DEFAULT_LIFE_PROFILE,
  now: Date,
) {
  const timeZone = profile.currentTimeZone;
  const todayIso = getDateIsoInTimeZone(timeZone, now);
  const todayW = getWeekdayInTimeZone(timeZone, now);
  const location = {
    id: 'profile_loc',
    nameAr: profile.currentCityName,
    nameEn: profile.currentCityName,
    lat: profile.currentLat,
    lng: profile.currentLng,
    tzOffsetHours: getTimeZoneUtcOffsetHours(timeZone, now),
    timeZone,
  };
  const prayers = calculateEgyptianPrayerTimes(location, now, profile.adhanLeadMinutes);
  const context = sleepContextFor({
    location,
    todayIso,
    timeZone,
    adhanLeadMinutes: profile.adhanLeadMinutes,
  });
  return {
    prayers,
    plan: computeDailyRhythmPlan(profile, prayers, {
      ...context,
      todayIso,
      todayWeekday: todayW,
      tomorrowWeekday: (todayW + 1) % 7,
      fastingOverride: 'auto',
    }),
  };
}

describe('computeProfilePreviewPlan (0A5)', () => {
  it.each([
    ['Cairo summer (UTC+3 DST)', { currentCityName: 'القاهرة', currentTimeZone: 'Africa/Cairo', currentLat: 30.0444, currentLng: 31.2357 }, new Date('2026-07-15T12:00:00Z')],
    ['Cairo winter (UTC+2)', { currentCityName: 'القاهرة', currentTimeZone: 'Africa/Cairo', currentLat: 30.0444, currentLng: 31.2357 }, new Date('2026-01-15T12:00:00Z')],
    ['Riyadh (Asia/Riyadh UTC+3)', { currentCityName: 'الرياض', currentTimeZone: 'Asia/Riyadh', currentLat: 24.7136, currentLng: 46.6753 }, new Date('2026-07-15T12:00:00Z')],
  ])('matches live plan for %s', (_label, locPatch, now) => {
    const profile = { ...DEFAULT_LIFE_PROFILE, ...locPatch };
    const { prayers, plan: live } = livePlanFor(profile, now);
    const preview = computeProfilePreviewPlan(profile, prayers, { travelActive: false, now });
    expect(preview).toEqual(live);
  });
});

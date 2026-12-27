import type { DailyRhythmPlan, GeoLocation, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { computeDailyRhythmPlan } from '../../engines/lifeRhythmEngine';
import {
  DEFAULT_TZ, calculateEgyptianPrayerTimes,
  getDateIsoInTimeZone,
  getTimeZoneUtcOffsetHours,
  getWeekdayInTimeZone,
} from '../../engines/prayerEngine';
import { sleepContextFor } from '../../app/sleepContext';

/**
 * Pure preview plan for Settings (`LifeProfileModal`), matching the live calculation's
 * time zone, DST offset on `now`, and neighbor-day `sleepContextFor`.
 */
export function computeProfilePreviewPlan(
  draft: LifeProfile,
  livePrayers: PrayerTimeItem[],
  opts: { travelActive?: boolean; now?: Date } = {},
): DailyRhythmPlan {
  const now = opts.now ?? new Date();
  const timeZone = draft.currentTimeZone || DEFAULT_TZ;
  const todayW = getWeekdayInTimeZone(timeZone, now);
  const todayIso = getDateIsoInTimeZone(timeZone, now);
  const location: GeoLocation = {
    id: 'profile_loc',
    nameAr: draft.currentCityName,
    nameEn: draft.currentCityName,
    lat: draft.currentLat,
    lng: draft.currentLng,
    tzOffsetHours: getTimeZoneUtcOffsetHours(timeZone, now),
    timeZone,
  };
  // Away from home `livePrayers` belong to the trip, so home neighbor days must not mix in.
  const previewPrayers = opts.travelActive
    ? livePrayers
    : calculateEgyptianPrayerTimes(location, now, draft.adhanLeadMinutes);
  const context = opts.travelActive
    ? undefined
    : sleepContextFor({
        location,
        todayIso,
        timeZone,
        adhanLeadMinutes: draft.adhanLeadMinutes,
      });
  return computeDailyRhythmPlan(draft, previewPrayers, {
    ...context,
    todayIso,
    todayWeekday: todayW,
    tomorrowWeekday: (todayW + 1) % 7,
    fastingOverride: 'auto',
  });
}

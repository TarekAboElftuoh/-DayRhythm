/** "Today" wired like `useRhythmDerivedState`: its own context builder, not the one the previews share. */
import type { GeoLocation, GoogleCalendarEventItem, LifeProfile, SunlightSettings } from '../../../types/dayrhythm';
import { computeDailyRhythmPlan } from '../../rhythm/dailyPlan';
import { prayersForDay } from '../../rhythm/dayContext';
import { sleepContextFor } from '../../rhythm/sleepContext';
import { sunGateFrom } from '../../rhythm/sleepSolver/buildDayAnchors';
import { weekdayOfIso } from '../../prayer/prayerWindows';

export function liveDay(p: {
  iso: string; location: GeoLocation; timeZone: string; profile: LifeProfile;
  calendarEvents?: GoogleCalendarEventItem[]; sunSettings?: SunlightSettings; fastingOverride?: 'auto' | 'fasting' | 'normal';
}) {
  const { iso, location, timeZone, profile } = p;
  const weekday = weekdayOfIso(iso)!;
  const prayers = prayersForDay(location, iso, timeZone, profile.adhanLeadMinutes);
  const { tomorrowIso, ...context } = sleepContextFor({
    location, todayIso: iso, timeZone, adhanLeadMinutes: profile.adhanLeadMinutes, calendarEvents: p.calendarEvents,
  });
  const plan = computeDailyRhythmPlan(profile, prayers, {
    ...context, sunGate: sunGateFrom(p.sunSettings), todayWeekday: weekday, tomorrowWeekday: (weekday + 1) % 7,
    todayIso: iso, tomorrowIso, timeZone, fastingOverride: p.fastingOverride ?? 'auto', heatBonusMl: 0,
  });
  return { iso, weekday, prayers, plan, profile };
}

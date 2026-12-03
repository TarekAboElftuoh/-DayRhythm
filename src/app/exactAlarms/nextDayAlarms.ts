import type { GeoLocation, LifeProfile, TravelState } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { resolveSuhoorStartMin } from '../../engines/rhythm/timelineIntervals';
import { buildTomorrowTimeline } from '../../engines/rhythm/tomorrowTimeline';
import { isTravelActiveOn } from '../../engines/schedule/travelPause';
import { loadSpecialFastDecisions } from '../../utils/specialFastDecisions';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import { SUHOOR_EMOJI, SUHOOR_TITLE_AR } from './alarmLabels';
import { buildMedAlarms, buildWaterAlarms } from './medWaterAlarms';
import { addDaysIso, buildPrayerAndSolarAlarms } from './prayerSunAlarms';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry, TomorrowAlarmDay } from './types';

/** Tomorrow's own date, prayers and plan (fasting included), same model as the Tomorrow card. */
export function buildTomorrowAlarmDay(p: {
  todayCairoIso: string;
  location: GeoLocation;
  activeTimeZone: string;
  lifeProfile: LifeProfile;
  travelState: TravelState;
}): TomorrowAlarmDay {
  const iso = addDaysIso(p.todayCairoIso, 1);
  const { prayers, plan } = buildTomorrowTimeline({
    tomorrowIso: iso,
    location: p.location,
    timeZone: p.activeTimeZone,
    profile: p.lifeProfile,
    travelState: p.travelState,
    specialFastDecisions: loadSpecialFastDecisions(),
  });
  return { iso, prayers, plan };
}

/**
 * Tomorrow's Fajr, doses, water and Suhoor, so they ring after midnight even if the app stays closed.
 * Ids carry tomorrow's date, exactly as tomorrow's own build writes them, so that build replaces them.
 */
export function buildNextDayAlarms(
  input: BuildExactAlarmsInput,
  ctx: AlarmBuildCtx,
  wakeAlarms: ExactAlarmEntry[]
): ExactAlarmEntry[] {
  const day = input.tomorrow;
  if (!day) return [];
  const next: BuildExactAlarmsInput = {
    ...input,
    todayCairoIso: day.iso,
    prayers: day.prayers,
    dailyRhythmPlan: day.plan,
    hydrationToday: { slots: [], cupsLogged: 0 } as unknown as BuildExactAlarmsInput['hydrationToday'],
    lowEnergyActive: input.lifeProfile.lowEnergyDateKey === day.iso,
    travelState: isTravelActiveOn(input.travelState, day.iso) ? input.travelState : { ...input.travelState, active: false },
  };
  const nextCtx: AlarmBuildCtx = { ...ctx, msForMinuteToday: (min) => ctx.msForMinuteToday(min + 1440) };

  const alarms = [
    ...buildPrayerAndSolarAlarms({ ...next, prayers: day.prayers.filter((p) => p.id === 'fajr') }, nextCtx),
    ...buildMedAlarms(next, nextCtx),
    ...buildWaterAlarms(next, nextCtx),
  ];

  const fajrMin = day.prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const suhoorMin = resolveSuhoorStartMin(day.plan, input.lifeProfile, fajrMin);
  // A queued wake for tomorrow that is already the combined Suhoor alarm covers it.
  const coveredByWake =
    wakeAlarms.some((a) => a.id === `wake_${day.iso}`) &&
    input.dailyRhythmPlan.suhoorStartMin === input.dailyRhythmPlan.wakeMin;
  if (day.plan.isFastingToday && suhoorMin < fajrMin && !coveredByWake) {
    alarms.push({
      id: `suhoor_${day.iso}`,
      occurrenceKey: buildOccurrenceKey('suhoor', day.iso, suhoorMin),
      kind: 'event',
      title: `${SUHOOR_EMOJI} ${SUHOOR_TITLE_AR}`,
      body: `حان وقت الاستيقاظ للسحور (${formatMinutes12h(suhoorMin, 'ar')})`,
      triggerAtMs: nextCtx.msForMinuteToday(suhoorMin),
      snoozeMinutes: ctx.snoozeMinutes,
    });
  }
  return alarms.filter((a) => a.triggerAtMs > ctx.nowMs + 1_000);
}

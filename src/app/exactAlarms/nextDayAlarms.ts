import type { GeoLocation, LifeProfile, PrayerTimeItem, TravelState } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { ishaAlarmAfterMidnight } from '../../engines/prayer/prayerWindows';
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

/** High-latitude summers: tonight's Isha rings after midnight, so it is queued on tomorrow's date. */
function tonightLateIsha(today: PrayerTimeItem[], tomorrow: PrayerTimeItem[]): PrayerTimeItem[] {
  const tonight = today.find((p) => p.id === 'isha');
  if (!tonight || !ishaAlarmAfterMidnight(tonight, today)) return [];
  // Tomorrow's own minute when it is late too: the one the PC and tomorrow's build use for that date.
  const next = tomorrow.find((p) => p.id === 'isha');
  return [next && ishaAlarmAfterMidnight(next, tomorrow) ? next : tonight];
}

/** Id of tonight's post-midnight Isha: it sits in the next-day batch but is still tonight's prayer. */
export function tonightLateIshaId(input: BuildExactAlarmsInput): string | null {
  const day = input.tomorrow;
  return day && tonightLateIsha(input.prayers, day.prayers).length ? `prayer_${day.iso}_isha` : null;
}

/**
 * Tomorrow's prayers, doses, water, Suhoor and a post-midnight Isha, so they ring even if the app stays closed.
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

  // Tonight's late Isha takes the `prayer_<tomorrow>_isha` id. A tomorrow Isha that is itself past midnight
  // belongs to the day after: queued on tomorrow's date it would ring a day early.
  const lateIsha = tonightLateIsha(input.prayers, day.prayers);
  const nextPrayers = [
    ...day.prayers.filter((p) => p.id !== 'isha' || (!lateIsha.length && !ishaAlarmAfterMidnight(p, day.prayers))),
    ...lateIsha,
  ];
  const alarms = [
    // Prayers only: tomorrow's solar (red sun / sunset) alerts stay with tomorrow's own build.
    ...buildPrayerAndSolarAlarms({ ...next, prayers: nextPrayers }, nextCtx).filter((a) => a.id.startsWith('prayer_')),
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

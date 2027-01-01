import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { zonedMinuteToEpochMs } from '../../engines/rhythm/zonedAlarmTime';
import { resolvePrayerWindows, weekdayOfIso } from '../../engines/prayer/prayerWindows';
import { absoluteBedtime, daytimeCoreOf } from '../../engines/rhythm/sleepHabitWindow';
import { dayDawnMin } from '../../engines/rhythm/dawnGuard';
import { trueNowMs } from '../../engines/trueClock';
import type { BuildExactAlarmsInput, TomorrowAlarmDay } from './types';

export interface PrayerSilenceWindow {
  startMs: number;
  endMs: number;
}

/**
 * After-Adhan silence windows for the Android receiver; same rules as evaluateAudioSanctuary. Covers every day
 * whose alarms are queued, so tomorrow's prayers stay silent when the app was not opened.
 */
export function buildPrayerSilenceWindows(
  input: Pick<BuildExactAlarmsInput, 'activeTimeZone' | 'todayCairoIso' | 'lifeProfile' | 'prayers' | 'sanctuaryOverrideUntilMs' | 'tomorrow' | 'laterAlarmDays'>
): PrayerSilenceWindow[] {
  const profile = input.lifeProfile;
  const ahead = [...(input.tomorrow ? [input.tomorrow] : []), ...(input.laterAlarmDays ?? [])];
  const days: Array<Pick<TomorrowAlarmDay, 'iso' | 'prayers' | 'timeZone' | 'notBeforeMs'>> = [
    { iso: input.todayCairoIso, prayers: input.prayers, timeZone: input.activeTimeZone },
    ...ahead.flatMap(({ homeEve, ...day }) => (homeEve ? [{ ...day, ...homeEve }, day] : [day])),
  ];
  return days.flatMap(({ iso, prayers, timeZone, notBeforeMs = 0 }, index) => {
    const msForMinute = (min: number) => zonedMinuteToEpochMs(iso, min, timeZone ?? input.activeTimeZone);
    const oneTime = profile.oneTimeSilenceDateKey === iso ? profile.oneTimeSilenceMinutes ?? 0 : 0;
    return resolvePrayerWindows(prayers, profile, weekdayOfIso(iso))
      .map((w) => ({ startMin: w.startMin, endMin: w.startMin + (oneTime >= 5 && oneTime <= 120 ? oneTime : w.durationMin) }))
      // Last night's Isha can still be running after midnight: today's stands in for it.
      .flatMap((w) => (index === 0 && w.endMin > 1440 ? [{ startMin: w.startMin - 1440, endMin: w.endMin - 1440 }, w] : [w]))
      .map((w) => ({
        // A cancelled sanctuary stays cancelled until the override expires.
        startMs: Math.max(msForMinute(w.startMin), input.sanctuaryOverrideUntilMs, notBeforeMs),
        endMs: msForMinute(w.endMin),
      }))
      .filter((w) => w.endMs > w.startMs);
  });
}

/** Last night's, tonight's and tomorrow night's sleep silence plus a daytime core sleep, for the Android charge alarm. */
export function buildSleepSilenceWindows(
  input: Pick<BuildExactAlarmsInput, 'activeTimeZone' | 'dailyRhythmPlan' | 'sanctuaryOverrideUntilMs'>
): PrayerSilenceWindow[] {
  const nowMs = trueNowMs();
  const todayIso = getDateIsoInTimeZone(input.activeTimeZone, new Date(nowMs));
  const at = (min: number) => zonedMinuteToEpochMs(todayIso, min, input.activeTimeZone);
  const plan = input.dailyRhythmPlan;
  const bed = absoluteBedtime(plan);
  const core = daytimeCoreOf(plan);
  // This morning has its own bed and wake: tonight's differ on the eve of a fast.
  const spans: Array<[number, number]> = [
    [(plan.previousBedtimeAbsMin ?? bed) - 1440, dayDawnMin(plan)],
    ...(core ? [core] : []),
    [bed, 1440 + plan.wakeMin],
    [bed + 1440, 2880 + plan.wakeMin],
  ];
  return spans
    .filter(([start, end]) => end > start && end - start < 900)
    .map(([start, end]) => ({ startMs: Math.max(at(start), input.sanctuaryOverrideUntilMs), endMs: at(end) }))
    .filter((w) => w.endMs > w.startMs && w.endMs > nowMs);
}

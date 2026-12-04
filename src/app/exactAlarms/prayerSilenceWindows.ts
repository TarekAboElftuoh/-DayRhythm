import { getDateIsoInTimeZone, getWeekdayInTimeZone } from '../../engines/prayerEngine';
import { zonedMinuteToEpochMs } from '../../engines/rhythm/zonedAlarmTime';
import { resolvePrayerWindows } from '../../engines/prayer/prayerWindows';
import { trueNowMs } from '../../engines/trueClock';
import type { BuildExactAlarmsInput } from './types';

export interface PrayerSilenceWindow {
  startMs: number;
  endMs: number;
}

/** Today's after-Adhan silence windows for the Android receiver; same rules as evaluateAudioSanctuary. */
export function buildPrayerSilenceWindows(
  input: Pick<BuildExactAlarmsInput, 'activeTimeZone' | 'todayCairoIso' | 'lifeProfile' | 'prayers' | 'sanctuaryOverrideUntilMs'>
): PrayerSilenceWindow[] {
  const msForMinute = (min: number) => zonedMinuteToEpochMs(input.todayCairoIso, min, input.activeTimeZone);
  const profile = input.lifeProfile;
  const oneTime = profile.oneTimeSilenceDateKey === input.todayCairoIso ? profile.oneTimeSilenceMinutes ?? 0 : 0;

  return resolvePrayerWindows(input.prayers, profile, getWeekdayInTimeZone(input.activeTimeZone))
    // A post-midnight Isha is tonight's; keep the one just after last midnight silent too.
    .flatMap((w) => (w.startMin >= 1440 ? [{ ...w, startMin: w.startMin - 1440 }, w] : [w]))
    .map((w) => ({
      // A cancelled sanctuary stays cancelled until the override expires.
      startMs: Math.max(msForMinute(w.startMin), input.sanctuaryOverrideUntilMs),
      endMs: msForMinute(w.startMin + (oneTime >= 5 && oneTime <= 120 ? oneTime : w.durationMin)),
    }))
    .filter((w) => w.endMs > w.startMs);
}

/** Last night's, tonight's and tomorrow night's sleep silence, for the Android charge alarm. */
export function buildSleepSilenceWindows(
  input: Pick<BuildExactAlarmsInput, 'activeTimeZone' | 'dailyRhythmPlan' | 'sanctuaryOverrideUntilMs'>
): PrayerSilenceWindow[] {
  const nowMs = trueNowMs();
  const todayIso = getDateIsoInTimeZone(input.activeTimeZone, new Date(nowMs));
  const at = (min: number) => zonedMinuteToEpochMs(todayIso, min, input.activeTimeZone);
  const { bedtimeMin, wakeMin } = input.dailyRhythmPlan;
  const durationMin = (wakeMin - bedtimeMin + 1440) % 1440;
  if (durationMin <= 0 || durationMin >= 900) return [];
  return [-1, 0, 1]
    .map((day) => {
      const startMin = bedtimeMin + day * 1440;
      return { startMs: Math.max(at(startMin), input.sanctuaryOverrideUntilMs), endMs: at(startMin + durationMin) };
    })
    .filter((w) => w.endMs > w.startMs && w.endMs > nowMs);
}

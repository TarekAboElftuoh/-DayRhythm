import { getNowMinutesInTimeZone, getWeekdayInTimeZone } from '../../engines/prayerEngine';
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
  const nowMs = trueNowMs();
  const nowMin = getNowMinutesInTimeZone(input.activeTimeZone, new Date(nowMs));
  const minuteStartMs = nowMs - (nowMs % 60_000);
  const msForMinute = (min: number) => minuteStartMs + (min - nowMin) * 60_000;
  const profile = input.lifeProfile;
  const oneTime = profile.oneTimeSilenceDateKey === input.todayCairoIso ? profile.oneTimeSilenceMinutes ?? 0 : 0;

  return resolvePrayerWindows(input.prayers, profile, getWeekdayInTimeZone(input.activeTimeZone))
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
  const nowMin = getNowMinutesInTimeZone(input.activeTimeZone, new Date(nowMs));
  const minuteStartMs = nowMs - (nowMs % 60_000);
  const { bedtimeMin, wakeMin } = input.dailyRhythmPlan;
  const durationMin = (wakeMin - bedtimeMin + 1440) % 1440;
  if (durationMin <= 0 || durationMin >= 900) return [];
  return [-1, 0, 1]
    .map((day) => {
      const startMs = minuteStartMs + (bedtimeMin + day * 1440 - nowMin) * 60_000;
      return { startMs: Math.max(startMs, input.sanctuaryOverrideUntilMs), endMs: startMs + durationMin * 60_000 };
    })
    .filter((w) => w.endMs > w.startMs && w.endMs > nowMs);
}

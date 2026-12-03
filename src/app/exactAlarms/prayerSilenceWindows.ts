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

import { getNowMinutesInTimeZone, getWeekdayInTimeZone } from '../engines/prayerEngine';
import { resolveSunHabitFusions } from '../engines/rhythm/sunHabitFusion';
import { trueNowMs } from '../engines/trueClock';
import { sanitizeEmojis } from './capsuleTextHelpers';
import { isSoundFamily, type SoundFamily } from '../engines/audio/soundRegistry';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry, PrayerTimeEntry } from './exactAlarms/types';
import { buildNapAlarms, buildPrayerAndSolarAlarms, buildSunlightAlarms, buildWakeAndSuhoorAlarms } from './exactAlarms/prayerSunAlarms';
import { buildMedAlarms, buildWaterAlarms } from './exactAlarms/medWaterAlarms';
import { buildCalendarAndTaskAlarms, buildHabitAlarms } from './exactAlarms/calendarHabitAlarms';
import { sourceLabelForAlarmId } from './exactAlarms/alarmLabels';
import { buildNextDayAlarms } from './exactAlarms/nextDayAlarms';

import { filterTravelPausedHabits } from '../engines/schedule/travelPause';

export type { BuildExactAlarmsInput, ExactAlarmEntry, PrayerTimeEntry };

const KIND_FAMILY: Record<ExactAlarmEntry['kind'], SoundFamily> = {
  prayer: 'prayer', water: 'water', medication: 'medication', event: 'meeting', task: 'general', habit: 'habit_done',
};

/** Android's batch limit. */
const ALARM_CAP = 60;

/** Over the cap: wake / Suhoor stay first, then prayers and doses, then the rest by time. */
const capRank = (a: ExactAlarmEntry) =>
  a.id.startsWith('wake_') || a.id.startsWith('suhoor_') ? 0 : a.kind === 'prayer' || a.kind === 'medication' ? 1 : 2;

/** Resolved sound family (one of the 15 res/raw families) the native receiver plays for this alarm. */
function resolveAlarmFamily(a: ExactAlarmEntry): SoundFamily {
  if (isSoundFamily(a.soundFamily)) return a.soundFamily;
  if (a.id.startsWith('wake_') || a.id.startsWith('suhoor_')) return 'wake';
  if (a.id.startsWith('sleep_')) return 'sleep';
  if (a.id.startsWith('solar_')) return 'sunset';
  return KIND_FAMILY[a.kind] ?? 'general';
}

export function buildExactAlarms(input: BuildExactAlarmsInput): ExactAlarmEntry[] {
  const nowMs = trueNowMs();
  const nowMinInTz = getNowMinutesInTimeZone(input.activeTimeZone, new Date(nowMs));
  const minuteStartMs = nowMs - (nowMs % 60_000);
  const msForMinuteToday = (targetMin: number) => minuteStartMs + (targetMin - nowMinInTz) * 60_000;
  const todayW = getWeekdayInTimeZone(input.activeTimeZone);
  const snoozeMinutes =
    input.lifeProfile.defaultSnoozeMinutes === 10 || input.lifeProfile.defaultSnoozeMinutes === 15
      ? input.lifeProfile.defaultSnoozeMinutes
      : 5;

  const sleepDurMin = (input.dailyRhythmPlan.wakeMin - input.dailyRhythmPlan.bedtimeMin + 1440) % 1440;
  const isFullMuteMode = input.quietMode === 'silent_all' || input.quietMode === 'mute_audio';
  const hasFiniteQuietUntil =
    typeof input.quietUntilTs === 'number' && Number.isFinite(input.quietUntilTs) && input.quietUntilTs > 0;
  const isMutedByQuietModeAt = (triggerAtMs: number) => {
    if (!isFullMuteMode) return false;
    if (hasFiniteQuietUntil) return triggerAtMs <= (input.quietUntilTs as number);
    return true;
  };
  const isSilencedAt = (minOfDay: number, triggerAtMs: number) => {
    if (input.sanctuaryOverrideUntilMs > triggerAtMs) return false;
    if (sleepDurMin > 0 && sleepDurMin < 900) {
      const m = ((minOfDay % 1440) + 1440) % 1440;
      if ((m - input.dailyRhythmPlan.bedtimeMin + 1440) % 1440 < sleepDurMin) return true;
    }
    return false;
  };

  const ctx: AlarmBuildCtx = {
    nowMs,
    todayW,
    snoozeMinutes,
    msForMinuteToday,
    isSilencedAt,
  };

  const sunlightDeferred = input.travelState.active && (input.travelState.deferredCategories?.includes('sunlight') ?? false);
  const habits = filterTravelPausedHabits(input.habits ?? [], input.travelState, input.todayCairoIso);
  const fusions = resolveSunHabitFusions({
    habits,
    todayIso: input.todayCairoIso,
    todayWeekday: todayW,
    isFastingToday: Boolean(input.dailyRhythmPlan.isFastingToday),
    prayers: input.prayers,
    plan: input.dailyRhythmPlan,
    profile: input.lifeProfile,
    sunEnabled: input.sunlightSettings.enabled,
    sunSessions: input.sunlightSessions,
    lowEnergyActive: input.lowEnergyActive,
    sunlightDeferredByTravel: sunlightDeferred,
  });
  const fusionByHabit = new Map(fusions.map((f) => [f.habitId, f] as const));
  const fusedSessionIds = new Set(fusions.map((f) => f.sessionId));

  const wakeAlarms = buildWakeAndSuhoorAlarms(input, ctx);
  const alarms: ExactAlarmEntry[] = [
    ...buildPrayerAndSolarAlarms(input, ctx),
    ...buildWaterAlarms(input, ctx),
    ...buildMedAlarms(input, ctx),
    ...buildCalendarAndTaskAlarms(input, ctx),
    ...buildHabitAlarms({ ...input, habits }, ctx, fusionByHabit),
    ...buildSunlightAlarms(input, ctx, fusedSessionIds, sunlightDeferred),
    ...wakeAlarms,
    ...buildNextDayAlarms(input, ctx, wakeAlarms),
    ...buildNapAlarms(input, ctx),
  ];

  // Same exemption as the web path: the adhan override still rings in vibrate-only.
  const isVibrateOnlyAt = (a: ExactAlarmEntry) =>
    input.quietMode === 'vibrate_only' &&
    !(hasFiniteQuietUntil && a.triggerAtMs > (input.quietUntilTs as number)) &&
    !(a.kind === 'prayer' && input.adhanOverrideSilent);

  const kept = alarms
    .sort((a, b) => capRank(a) - capRank(b) || a.triggerAtMs - b.triggerAtMs)
    .slice(0, ALARM_CAP)
    .sort((a, b) => a.triggerAtMs - b.triggerAtMs);
  return kept.map((alarm) => ({
    ...alarm,
    ...(sourceLabelForAlarmId(alarm.id) ? { sourceLabel: sourceLabelForAlarmId(alarm.id) } : {}),
    ...(isVibrateOnlyAt(alarm) ? { muted: true } : {}),
    // Full mute never drops alarms: Android applies the silence policy at trigger time. 0 = until cancelled.
    ...(isMutedByQuietModeAt(alarm.triggerAtMs)
      ? { meetingUntilMs: hasFiniteQuietUntil ? (input.quietUntilTs as number) : 0 }
      : {}),
    soundFamily: resolveAlarmFamily(alarm),
    title: sanitizeEmojis(alarm.title, 2),
    body: sanitizeEmojis(alarm.body, 2),
  }));
}

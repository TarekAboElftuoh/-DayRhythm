import { getWeekdayInTimeZone } from '../engines/prayerEngine';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import { trueNowMs } from '../engines/trueClock';
import { sanitizeEmojis } from './capsuleTextHelpers';
import { isSoundFamily, type SoundFamily } from '../engines/audio/soundRegistry';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry, PrayerTimeEntry } from './exactAlarms/types';
import { buildNapAlarms, buildPrayerAndSolarAlarms, buildSunlightAlarms, buildWakeAndSuhoorAlarms } from './exactAlarms/prayerSunAlarms';
import { buildMedAlarms, buildWaterAlarms } from './exactAlarms/medWaterAlarms';
import { buildCalendarAndTaskAlarms, buildHabitAlarms } from './exactAlarms/calendarHabitAlarms';
import { sourceLabelForAlarmId } from './exactAlarms/alarmLabels';
import { buildNextDayAlarms, tonightLateIshaId } from './exactAlarms/nextDayAlarms';
import { buildRenewalAlarm } from './exactAlarms/renewalAlarm';

import { absoluteBedtime, morningSleepStart } from '../engines/rhythm/sleepHabitWindow';

export type { BuildExactAlarmsInput, ExactAlarmEntry, PrayerTimeEntry };

const KIND_FAMILY: Record<ExactAlarmEntry['kind'], SoundFamily> = {
  prayer: 'prayer', water: 'water', medication: 'medication', event: 'meeting', calendar: 'wake', task: 'general', habit: 'habit_done',
};

/** Mirrors ExactAlarmScheduler.MAX_BATCH_ITEMS (Android itself allows 500). */
const ALARM_CAP = 120;

/** Doses of every day first, then near-term alarms, then future coverage. */
const capRank = (a: ExactAlarmEntry, nextDayIds: ReadonlySet<string>, tomorrow?: string) => {
  const future = nextDayIds.has(a.id);
  if (a.kind === 'medication') return 0;
  const wakeOrSuhoor = a.id.startsWith('wake_') || a.id.startsWith('suhoor_');
  if (wakeOrSuhoor && (!future || a.id.endsWith(`_${tomorrow}`))) return 0;
  if (future) return a.kind === 'water' ? 4 : 3;
  return a.kind === 'prayer' ? 1 : 2;
};

/** Resolved sound family (one of the 15 res/raw families) the native receiver plays for this alarm. */
function resolveAlarmFamily(a: ExactAlarmEntry): SoundFamily {
  if (isSoundFamily(a.soundFamily)) return a.soundFamily;
  if (a.id.startsWith('wake_') || a.id.startsWith('suhoor_')) return 'wake';
  if (a.id.startsWith('sleep_')) return 'sleep';
  if (a.id.startsWith('solar_')) return 'sunset';
  return KIND_FAMILY[a.kind] ?? 'general';
}

export function buildExactAlarms(input: BuildExactAlarmsInput): ExactAlarmEntry[] {
  return buildExactAlarmBatch(input).alarms;
}

export function buildExactAlarmBatch(input: BuildExactAlarmsInput) {
  const nowMs = trueNowMs();
  // Real date + wall clock, so a DST change between now and the alarm never shifts it.
  const msForMinuteToday = (targetMin: number) => zonedMinuteToEpochMs(input.todayCairoIso, targetMin, input.activeTimeZone);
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
      const plan = input.dailyRhythmPlan;
      if (plan.previousBedtimeAbsMin !== undefined) {
        const morningStart = morningSleepStart(plan);
        const bed = absoluteBedtime(plan);
        return (minOfDay >= morningStart && minOfDay < plan.dayStartMin) ||
          (minOfDay >= bed && minOfDay < 1440 + plan.wakeMin);
      }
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
  const habitBatch = buildHabitAlarms(input, ctx);
  const calendarBatch = buildCalendarAndTaskAlarms(input, ctx);
  const wakeAlarms = buildWakeAndSuhoorAlarms(input, ctx)
    .filter((a) => a.id !== `wake_${input.tomorrow?.iso}`);
  const nextDayAlarms = buildNextDayAlarms(input, ctx);
  const nextDayIds = new Set(nextDayAlarms.map((a) => a.id));
  const lateIshaId = tonightLateIshaId(input);
  if (lateIshaId) nextDayIds.delete(lateIshaId);
  const alarms: ExactAlarmEntry[] = [
    ...buildPrayerAndSolarAlarms(input, ctx),
    ...buildWaterAlarms(input, ctx),
    ...buildMedAlarms(input, ctx, true),
    ...calendarBatch.alarms,
    ...habitBatch.alarms,
    ...buildSunlightAlarms(input, ctx, sunlightDeferred),
    ...wakeAlarms,
    ...nextDayAlarms,
    ...buildNapAlarms(input, ctx),
  ];

  // Same exemption as the web path: the adhan override still rings in vibrate-only.
  const isVibrateOnlyAt = (a: ExactAlarmEntry) =>
    input.quietMode === 'vibrate_only' &&
    !(hasFiniteQuietUntil && a.triggerAtMs > (input.quietUntilTs as number)) &&
    !(a.kind === 'prayer' && input.adhanOverrideSilent);

  // Android always lets the prayer call through full mute, so the switch travels as the alarm's own mark.
  const isMutedAdhan = (a: ExactAlarmEntry) =>
    a.id.startsWith('prayer_') && !input.adhanOverrideSilent && isMutedByQuietModeAt(a.triggerAtMs);

  // Same item name within one minute is one alarm, whatever its id or source (two names in one alert).
  const NAMED_KINDS = new Set<ExactAlarmEntry['kind']>(['event', 'calendar', 'habit', 'prayer']);
  const normTitle = (t: string) => t.replace(/[\u2066-\u2069\u200E\u200F\uFE0F\u200D]/g, '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const seenNames = new Map<string, number[]>();
  const deduped = alarms
    .sort((a, b) => capRank(a, nextDayIds, input.tomorrow?.iso) - capRank(b, nextDayIds, input.tomorrow?.iso) || a.triggerAtMs - b.triggerAtMs)
    .filter((alarm) => {
      if (seenIds.has(alarm.id)) return false;
      if (alarm.occurrenceKey && seenKeys.has(alarm.occurrenceKey)) return false;
      if (NAMED_KINDS.has(alarm.kind)) {
        const nameKey = normTitle(alarm.title);
        const minute = Math.round(alarm.triggerAtMs / 60_000);
        const minutes = seenNames.get(nameKey) ?? [];
        if (nameKey && minutes.some((m) => Math.abs(m - minute) <= 1)) return false;
        seenNames.set(nameKey, [...minutes, minute]);
      }
      seenIds.add(alarm.id);
      if (alarm.occurrenceKey) seenKeys.add(alarm.occurrenceKey);
      return true;
    });
  // One slot stays free for the renewal reminder.
  const room = input.tomorrow ? ALARM_CAP - 1 : ALARM_CAP;
  const dropped = deduped.slice(room)
    .filter((a) => a.kind === 'medication' || (a.kind === 'prayer' && nextDayIds.has(a.id)))
    .map((a) => a.triggerAtMs);
  const renewal = buildRenewalAlarm(input, dropped.length ? Math.min(...dropped) : undefined, nowMs, snoozeMinutes);
  const kept = [...deduped.slice(0, room), ...(renewal ? [renewal] : [])]
    .sort((a, b) => a.triggerAtMs - b.triggerAtMs);
  const decorated = kept.map((alarm) => ({
    ...alarm,
    ...(alarm === renewal ? { renewalMarker: true, batchTruncated: deduped.length > room } : {}),
    ...(sourceLabelForAlarmId(alarm.id) ? { sourceLabel: sourceLabelForAlarmId(alarm.id) } : {}),
    ...(isVibrateOnlyAt(alarm) || isMutedAdhan(alarm) ? { muted: true } : {}),
    // Full mute never drops alarms: Android applies the silence policy at trigger time. 0 = until cancelled.
    ...(isMutedByQuietModeAt(alarm.triggerAtMs)
      ? { meetingUntilMs: hasFiniteQuietUntil ? (input.quietUntilTs as number) : 0 }
      : {}),
    soundFamily: resolveAlarmFamily(alarm),
    title: sanitizeEmojis(alarm.title, 2),
    body: sanitizeEmojis(alarm.body, 2),
  }));
  return { alarms: decorated, habitSlots: habitBatch.slots, habitDate: input.todayCairoIso, itemSlots: calendarBatch.itemSlots };
}

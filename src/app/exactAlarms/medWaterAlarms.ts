import { formatMinutes12h } from '../../engines/prayerEngine';
import { buildMedicationAlarmEntries } from '../../engines/lifeRhythmEngine';
import { rememberEvening } from '../../engines/rhythm/eveningBedtime';
import { buildMedDayContext } from '../../engines/rhythm/medDayContext';
import { buildOccurrenceKey, hasFiredInSession, isOccurrenceDismissed } from '../alarmOccurrenceGuard';
import { wakeHydrationAlertCopy } from '../wakeHydrationAlertCopy';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry } from './types';

/** Builds unlogged hydration cup alarms respecting travel deferral and low-energy thinning. */
export function buildWaterAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx): ExactAlarmEntry[] {
  const deferWaterAlarm = input.travelState.active && (input.travelState.deferredCategories?.includes('water') ?? false);
  if (!input.waterRemindersEnabled || !input.hydrationToday || deferWaterAlarm) return [];

  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;
  const totalCups = input.dailyRhythmPlan.hydrationSlots.length || input.targetCups;

  input.dailyRhythmPlan.hydrationSlots.forEach((slot, idx) => {
    if (slot.silent || input.hydrationToday?.slots[idx]) return;
    if (input.lowEnergyActive && idx % 2 === 1) return;
    const triggerAtMs = msForMinuteToday(slot.timeMinutes);
    if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(slot.timeMinutes, triggerAtMs)) {
      const copy = slot.kind === 'wake_electrolyte'
        ? wakeHydrationAlertCopy(input.dailyRhythmPlan.isFastingToday)
        : {
          title: `💧 كوب ماء #${slot.cupIndex} من ${totalCups}`,
          body: `موعد شرب ${input.dailyRhythmPlan.cupSizeMl} مل (${formatMinutes12h(slot.timeMinutes, 'ar')})\nالهدف اليومي: ${input.hydrationToday?.cupsLogged ?? 0}/${totalCups} كوب منجز حتى الآن`,
        };
      alarms.push({
        id: `water_${input.todayCairoIso}_${slot.cupIndex}`,
        occurrenceKey: buildOccurrenceKey(`water_${slot.cupIndex}`, input.todayCairoIso, slot.timeMinutes),
        kind: 'water',
        ...copy,
        triggerAtMs,
        snoozeMinutes,
      });
    }
  });
  return alarms;
}

/** Builds medication dose alarms adjusted for fasting and travel deferrals. */
export function buildMedAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx, carryLastNight = false): ExactAlarmEntry[] {
  const dayCtx = buildMedDayContext({
    dateIso: input.todayCairoIso, prayers: input.prayers, plan: input.dailyRhythmPlan, profile: input.lifeProfile,
  });
  if (carryLastNight) rememberEvening(input.todayCairoIso, input.dailyRhythmPlan);
  const fastingBrokenToday = Boolean(input.dailyRhythmPlan.autoFastToday && !input.dailyRhythmPlan.isFastingToday);
  return buildMedicationAlarmEntries({
    ...dayCtx,
    medications: input.medications,
    todayIso: input.todayCairoIso,
    nowMs: ctx.nowMs,
    snoozeMinutes: ctx.snoozeMinutes,
    travelState: input.travelState,
    fastingBrokenToday,
    carryLastNight,
    isOccurrenceSuppressed: (key) => hasFiredInSession(key) || isOccurrenceDismissed(key),
    msForMinuteToday: ctx.msForMinuteToday,
    isSilencedAt: (min, triggerAtMs) => input.sanctuaryOverrideUntilMs <= triggerAtMs && dayCtx.isAsleepAt(min),
  });
}

import { formatMinutes12h } from '../../engines/prayerEngine';
import { buildMedicationAlarmEntries } from '../../engines/lifeRhythmEngine';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry } from './types';

/** Builds unlogged hydration cup alarms respecting travel deferral and low-energy thinning. */
export function buildWaterAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx): ExactAlarmEntry[] {
  const deferWaterAlarm = input.travelState.active && (input.travelState.deferredCategories?.includes('water') ?? false);
  if (!input.waterRemindersEnabled || !input.hydrationToday || deferWaterAlarm) return [];

  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;
  const totalCups = input.dailyRhythmPlan.hydrationSlots.length || input.targetCups;

  input.dailyRhythmPlan.hydrationSlots.forEach((slot, idx) => {
    if (input.hydrationToday?.slots[idx]) return;
    if (input.lowEnergyActive && idx % 2 === 1) return;
    const triggerAtMs = msForMinuteToday(slot.timeMinutes);
    if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(slot.timeMinutes, triggerAtMs)) {
      alarms.push({
        id: `water_${input.todayCairoIso}_${slot.cupIndex}`,
        occurrenceKey: buildOccurrenceKey(`water_${slot.cupIndex}`, input.todayCairoIso, slot.timeMinutes),
        kind: 'water',
        title: `💧 كوب ماء #${slot.cupIndex} من ${totalCups}`,
        body: `موعد شرب ${input.dailyRhythmPlan.cupSizeMl} مل (${formatMinutes12h(slot.timeMinutes, 'ar')})\nالهدف اليومي: ${input.hydrationToday?.cupsLogged ?? 0}/${totalCups} كوب منجز حتى الآن`,
        triggerAtMs,
        snoozeMinutes,
      });
    }
  });
  return alarms;
}

/** Builds medication dose alarms adjusted for fasting and travel deferrals. */
export function buildMedAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx): ExactAlarmEntry[] {
  const alarmFajrMin = input.prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const alarmMaghribMin = input.prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? 17 * 60 + 30;
  return buildMedicationAlarmEntries({
    medications: input.medications,
    todayIso: input.todayCairoIso,
    todayWeekday: ctx.todayW,
    isFastingToday: Boolean(input.dailyRhythmPlan.isFastingToday),
    fajrMin: alarmFajrMin,
    maghribMin: alarmMaghribMin,
    nowMs: ctx.nowMs,
    snoozeMinutes: ctx.snoozeMinutes,
    deferredMedIds: input.travelState.active ? input.travelState.deferredMedIds ?? [] : null,
    msForMinuteToday: ctx.msForMinuteToday,
    isSilencedAt: ctx.isSilencedAt,
  });
}

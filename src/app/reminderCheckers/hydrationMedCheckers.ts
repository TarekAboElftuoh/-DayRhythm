import { computeMedicationDaysLeft, DOSE_COLLISION_NOTE_AR, medOccurrenceKey, resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import { buildMedDayContext, isDoseTakenOn, isMedActiveOn, medDoseKeys } from '../../engines/rhythm/medDayContext';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import { wakeHydrationAlertCopy } from '../wakeHydrationAlertCopy';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './types';

/** Checks unlogged hydration slots (skipping odd slots in low-energy mode and deferred travel). */
export function checkWaterReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const deferWater = p.travelState.active && (p.travelState.deferredCategories?.includes('water') ?? false);
  if (!p.waterRemindersEnabled || !p.hydrationToday || deferWater) return;

  p.dailyRhythmPlan.hydrationSlots.forEach((slot, idx) => {
    if (slot.silent || p.hydrationToday?.slots[idx]) return;
    if (p.lowEnergyActive && idx % 2 === 1) return;
    const occurrenceKey = buildOccurrenceKey(`water_${slot.cupIndex}`, ctx.todayIso, slot.timeMinutes);
    const key = `${ctx.todayIso}:water:${slot.cupIndex}`;
    if (p.firedReminderKeysRef.current.has(key)) return;
    if (!ctx.canFireScheduled(occurrenceKey, slot.timeMinutes, 4)) return;
    const wakeCopy = slot.kind === 'wake_electrolyte'
      ? wakeHydrationAlertCopy(p.dailyRhythmPlan.isFastingToday)
      : undefined;
    const fired = p.triggerTaskAlert('💧', 'water', {
      privacyEmoji: '💧',
      displayTitle: wakeCopy?.title ?? `موعد شرب كوب ماء (${p.dailyRhythmPlan.cupSizeMl} مل)`,
      ...(wakeCopy && { description: wakeCopy.body, isWakeElectrolyte: true }),
      sourceLabel: 'ترطيب يومي',
      occurrenceKey,
    });
    if (fired !== false) p.firedReminderKeysRef.current.add(key);
  });
}

/** Checks due medication doses adjusted for fasting policy and travel deferrals. A dose during sleep vibrates only. */
export function checkMedicationReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const dayCtx = buildMedDayContext({
    dateIso: ctx.todayIso, prayers: p.prayers, plan: p.dailyRhythmPlan, profile: p.lifeProfile,
  });

  p.medications.forEach((med) => {
    if (!isMedActiveOn(med, ctx.todayIso, p.travelState)) return;
    const isMulti = medDoseKeys(med).length > 1;

    resolveMedicationDosesForDay(med, dayCtx).doses.forEach((dose) => {
      if (isDoseTakenOn(med, ctx.todayIso, dose.originalTime24)) return;

      const occurrenceKey = medOccurrenceKey(med.id, dose, ctx.todayIso);
      const key = `${ctx.todayIso}:med:${med.id}:${dose.effectiveTime24}:${dose.originalTime24}`;
      if (p.firedReminderKeysRef.current.has(key)) return;
      if (!ctx.canFireScheduled(occurrenceKey, dose.effectiveMin, 4)) return;
      const fired = p.triggerTaskAlert('💊', 'medication', {
        privacyEmoji: '💊',
        displayTitle: `موعد الجرعة: ${med.name}`,
        sourceLabel: dose.wasShifted ? 'العلاجات والأدوية · معدّل للصيام' : 'العلاجات والأدوية',
        ...(dose.collides ? { description: DOSE_COLLISION_NOTE_AR } : {}),
        medicationId: med.id,
        medicationDoseTime24: isMulti ? dose.originalTime24 : undefined,
        occurrenceKey,
        ...(dayCtx.isAsleepAt(dose.effectiveMin) ? { bypassSanctuary: true, soundRule: 'vibrate' as const } : {}),
      });
      if (fired !== false) p.firedReminderKeysRef.current.add(key);
    });
  });
}

/** Records today's refill-alert keys for medications approaching stock depletion. */
export function markLowMedicationRefillKeys(p: UseRemindersEffectParams, todayIso: string): void {
  p.medications.forEach((med) => {
    if (typeof med.remainingDoses !== 'number' || med.remainingDoses < 0) return;
    const alertLeadDays = Math.max(1, Math.min(14, med.refillAlertDays ?? 3));
    const daysLeft = computeMedicationDaysLeft(
      med.remainingDoses,
      med.times24 && med.times24.length > 0 ? med.times24.length : 1,
      med.daysOfWeek
    );
    if (daysLeft <= alertLeadDays) {
      const refillKey = `${todayIso}:med_refill:${med.id}`;
      if (!p.firedReminderKeysRef.current.has(refillKey)) p.firedReminderKeysRef.current.add(refillKey);
    }
  });
}

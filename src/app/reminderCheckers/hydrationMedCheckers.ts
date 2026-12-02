import { computeMedicationDaysLeft, resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './types';

/** Checks unlogged hydration slots (skipping odd slots in low-energy mode and deferred travel). */
export function checkWaterReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const deferWater = p.travelState.active && (p.travelState.deferredCategories?.includes('water') ?? false);
  if (!p.waterRemindersEnabled || !p.hydrationToday || deferWater) return;

  p.dailyRhythmPlan.hydrationSlots.forEach((slot, idx) => {
    if (p.hydrationToday?.slots[idx]) return;
    if (p.lowEnergyActive && idx % 2 === 1) return;
    const occurrenceKey = buildOccurrenceKey(`water_${slot.cupIndex}`, ctx.todayIso, slot.timeMinutes);
    const key = `${ctx.todayIso}:water:${slot.cupIndex}`;
    if (p.firedReminderKeysRef.current.has(key)) return;
    if (!ctx.canFireScheduled(occurrenceKey, slot.timeMinutes, 4)) return;
    const fired = p.triggerTaskAlert('💧', 'water', {
      privacyEmoji: '💧',
      displayTitle: `موعد شرب كوب ماء (${p.dailyRhythmPlan.cupSizeMl} مل)`,
      sourceLabel: 'ترطيب يومي',
      occurrenceKey,
    });
    if (fired !== false) p.firedReminderKeysRef.current.add(key);
  });
}

/** Checks due medication doses adjusted for fasting policy and travel deferrals. */
export function checkMedicationReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const deferredMedsSet = p.travelState.active ? new Set(p.travelState.deferredMedIds ?? []) : null;
  const fajrMin = p.prayers.find((x) => x.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const maghribMin = p.prayers.find((x) => x.id === 'maghrib')?.adhanMinutes ?? 17 * 60 + 30;

  p.medications.forEach((med) => {
    if (deferredMedsSet?.has(med.id)) return;
    if (med.daysOfWeek && med.daysOfWeek.length > 0 && !med.daysOfWeek.includes(ctx.todayW)) return;
    const rawTimesCount = med.times24 && med.times24.length > 0 ? med.times24.length : med.time24 ? 1 : 0;
    const resolved = resolveMedicationDosesForDay(med, {
      isFastingToday: Boolean(p.dailyRhythmPlan.isFastingToday),
      fajrMin,
      maghribMin,
    });
    const takenDoses = med.takenDateKey === ctx.todayIso ? med.takenDosesToday ?? [] : [];

    resolved.doses.forEach((dose) => {
      const alreadyTaken =
        rawTimesCount > 1
          ? takenDoses.includes(dose.originalTime24) || takenDoses.includes(dose.effectiveTime24)
          : med.takenDateKey === ctx.todayIso;
      if (alreadyTaken) return;

      const occurrenceKey = buildOccurrenceKey(`med_${med.id}`, ctx.todayIso, dose.effectiveMin);
      const key = `${ctx.todayIso}:med:${med.id}:${dose.effectiveTime24}`;
      if (p.firedReminderKeysRef.current.has(key)) return;
      if (!ctx.canFireScheduled(occurrenceKey, dose.effectiveMin, 4)) return;
      const fired = p.triggerTaskAlert('💊', 'medication', {
        privacyEmoji: '💊',
        displayTitle: `موعد الجرعة: ${med.name}`,
        sourceLabel: dose.wasShifted ? 'العلاجات والأدوية · معدّل للصيام' : 'العلاجات والأدوية',
        medicationId: med.id,
        medicationDoseTime24: rawTimesCount > 1 ? dose.originalTime24 : undefined,
        occurrenceKey,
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

import { computeMedicationDaysLeft, medOccurrenceKey, resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import { doseTimingNoteAr, wasDoseDeferredByFasting } from '../../engines/rhythm/medicationSchedule';
import { buildMedDayContext, isDoseTakenOn, isMedActiveOn, medDoseKeys } from '../../engines/rhythm/medDayContext';
import { buildNativeMedicationSafetyFields, isMinuteInSanctuary, planMedicationDoseFollowUp } from '../../engines/rhythm/medicationSafety';
import { zonedMinuteToEpochMs } from '../../engines/rhythm/zonedAlarmTime';
import { MEDICATION_FOLLOW_UP_MINUTES } from '../../types/rhythm/waveOne';
import { addDaysIso } from '../../engines/schedule/travelPause';
import { buildOccurrenceKey, hasFiredInSession, isOccurrenceDismissed } from '../alarmOccurrenceGuard';
import { wakeHydrationAlertCopy } from '../wakeHydrationAlertCopy';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './types';

const WATER_REPEAT_MIN = 30;

/** Checks unlogged hydration slots (skipping odd slots in low-energy mode and deferred travel). */
export function checkWaterReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const deferWater = p.travelState.active && (p.travelState.deferredCategories?.includes('water') ?? false);
  if (!p.waterRemindersEnabled || !p.hydrationToday || deferWater) return;

  p.dailyRhythmPlan.hydrationSlots.forEach((slot, idx) => {
    if (slot.silent || p.hydrationToday?.slots[idx]) return;
    if (p.lowEnergyActive && idx % 2 === 1) return;
    const occurrenceKey = buildOccurrenceKey(`water_${slot.cupIndex}`, ctx.todayIso, slot.timeMinutes);
    // With its time: an unlogged cup moved well later (a fast chosen mid-day) rings again, as the native alarm does.
    // A small shift, such as a late weather update, does not.
    const prefix = `${ctx.todayIso}:water:${slot.cupIndex}:`;
    const key = prefix + slot.timeMinutes;
    const rang = [...p.firedReminderKeysRef.current].filter((k) => k.startsWith(prefix)).map((k) => Number(k.slice(prefix.length)));
    if (rang.some((minute) => slot.timeMinutes - minute < WATER_REPEAT_MIN)) return;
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
  const fastingBrokenToday = Boolean(p.dailyRhythmPlan.autoFastToday && !p.dailyRhythmPlan.isFastingToday);
  const nowMs = Date.now();

  p.medications.forEach((med) => {
    if (!isMedActiveOn(med, ctx.todayIso, p.travelState)) return;
    const isMulti = medDoseKeys(med).length > 1;

    resolveMedicationDosesForDay(med, dayCtx).doses.forEach((dose) => {
      if (isDoseTakenOn(med, ctx.todayIso, dose.originalTime24)) return;

      const occurrenceKey = medOccurrenceKey(med.id, dose, ctx.todayIso);
      const scheduledAtMs = zonedMinuteToEpochMs(ctx.todayIso, dose.effectiveMin, p.activeTimeZone);
      const followUpMin = dose.effectiveMin + MEDICATION_FOLLOW_UP_MINUTES;
      const inSanctuaryFollowUp = () =>
        isMinuteInSanctuary({
          minOfDay: followUpMin,
          prayers: p.prayers,
          profile: p.lifeProfile,
          dateIso: ctx.todayIso,
          isAsleepAt: dayCtx.isAsleepAt,
        });
      const doseFollowUp = planMedicationDoseFollowUp({
        med,
        occurrenceKey,
        scheduledAtMs,
        dateIso: ctx.todayIso,
        doseKey: dose.originalTime24,
        isSanctuaryAt: inSanctuaryFollowUp,
      });
      const safety = buildNativeMedicationSafetyFields({ med, scheduledAtMs, doseFollowUp });
      const key = `${ctx.todayIso}:med:${med.id}:${dose.effectiveTime24}:${dose.originalTime24}`;
      const catchUpDue =
        fastingBrokenToday &&
        scheduledAtMs <= nowMs &&
        wasDoseDeferredByFasting(med, dose.effectiveMin, dayCtx.fajrMin, dayCtx.maghribMin) &&
        !hasFiredInSession(occurrenceKey) &&
        !isOccurrenceDismissed(occurrenceKey);
      if (!p.firedReminderKeysRef.current.has(key) && (ctx.canFireScheduled(occurrenceKey, dose.effectiveMin, 4) || catchUpDue)) {
        const fired = p.triggerTaskAlert('💊', 'medication', {
          privacyEmoji: '💊',
          displayTitle: `موعد الجرعة: ${med.name}`,
          sourceLabel: dose.wasShifted ? 'العلاجات والأدوية · معدّل للصيام' : 'العلاجات والأدوية',
          ...(doseTimingNoteAr(dose) ? { description: doseTimingNoteAr(dose) } : {}),
          medicationId: med.id,
          medicationDoseTime24: isMulti ? dose.originalTime24 : undefined,
          occurrenceKey,
          ...safety,
          ...(dayCtx.isAsleepAt(dose.effectiveMin) ? { bypassSanctuary: true, soundRule: 'vibrate' as const } : {}),
        });
        if (fired !== false) p.firedReminderKeysRef.current.add(key);
        return;
      }

      // Single 30-min follow-up for an unlogged dose (suppressed during prayer/sleep sanctuary — D2).
      if (doseFollowUp && followUpMin < 1440 && !inSanctuaryFollowUp()) {
        const followKey = `${ctx.todayIso}:med_followup:${med.id}:${dose.originalTime24}`;
        if (!p.firedReminderKeysRef.current.has(followKey) && ctx.canFireScheduled(doseFollowUp.occurrenceKey, followUpMin, 4)) {
          const followSafety = buildNativeMedicationSafetyFields({ med, scheduledAtMs: doseFollowUp.dueAtMs, doseFollowUp: null });
          const fired = p.triggerTaskAlert('💊', 'medication', {
            privacyEmoji: '💊',
            displayTitle: `تذكير متابعة: ${med.name}`,
            sourceLabel: 'العلاجات والأدوية · متابعة بعد 30 د',
            medicationId: med.id,
            medicationDoseTime24: isMulti ? dose.originalTime24 : undefined,
            occurrenceKey: doseFollowUp.occurrenceKey,
            ...followSafety,
          });
          if (fired !== false) p.firedReminderKeysRef.current.add(followKey);
        }
      }
    });

    // Midnight-crossing follow-ups for yesterday's 23:30-23:59 unlogged doses.
    const yesterdayIso = addDaysIso(ctx.todayIso, -1);
    if (isMedActiveOn(med, yesterdayIso, p.travelState)) {
      const yCtx = buildMedDayContext({ dateIso: yesterdayIso, prayers: p.prayers, plan: p.dailyRhythmPlan, profile: p.lifeProfile });
      resolveMedicationDosesForDay(med, yCtx).doses.forEach((dose) => {
        const followUpAxis = dose.effectiveMin + MEDICATION_FOLLOW_UP_MINUTES;
        if (followUpAxis < 1440 || isDoseTakenOn(med, yesterdayIso, dose.originalTime24)) return;
        const wrappedMin = followUpAxis - 1440;
        const occKey = medOccurrenceKey(med.id, dose, yesterdayIso);
        const schedMs = zonedMinuteToEpochMs(yesterdayIso, dose.effectiveMin, p.activeTimeZone);
        const inSanctuary = () => isMinuteInSanctuary({
          minOfDay: wrappedMin, prayers: p.prayers, profile: p.lifeProfile, dateIso: ctx.todayIso, isAsleepAt: dayCtx.isAsleepAt,
        });
        const yFollowUp = planMedicationDoseFollowUp({
          med, occurrenceKey: occKey, scheduledAtMs: schedMs, dateIso: yesterdayIso, doseKey: dose.originalTime24, isSanctuaryAt: inSanctuary,
        });
        if (!yFollowUp || inSanctuary()) return;
        const followKey = `${yesterdayIso}:med_followup:${med.id}:${dose.originalTime24}`;
        if (!p.firedReminderKeysRef.current.has(followKey) && ctx.canFireScheduled(yFollowUp.occurrenceKey, wrappedMin, 4)) {
          const followSafety = buildNativeMedicationSafetyFields({ med, scheduledAtMs: yFollowUp.dueAtMs, doseFollowUp: null });
          const fired = p.triggerTaskAlert('💊', 'medication', {
            privacyEmoji: '💊',
            displayTitle: `تذكير متابعة: ${med.name}`,
            sourceLabel: 'العلاجات والأدوية · متابعة بعد 30 د',
            medicationId: med.id,
            medicationDoseTime24: isMulti ? dose.originalTime24 : undefined,
            occurrenceKey: yFollowUp.occurrenceKey,
            ...followSafety,
          });
          if (fired !== false) p.firedReminderKeysRef.current.add(followKey);
        }
      });
    }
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

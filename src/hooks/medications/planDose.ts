import { hasPrayerMutation } from '../../ai/actions/day';
import { getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { medOccurrenceKey, resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import { doseAxisMin, doseDateAt } from '../../engines/rhythm/lateDose';
import { DOSE_LOG_DAYS, isDoseTakenOn, isMedActiveOn, medDoseKeys, skippedDoseKeys, type MedDayContext } from '../../engines/rhythm/medDayContext';
import { computeEarliestSafeDoseAtMs, isDoseBeforeEarliestSafe } from '../../engines/rhythm/medicationSafety';
import { addDaysIso } from '../../engines/schedule/travelPause';
import type { MedicationItem } from '../../types/dayrhythm';
import type { MedicationActionProposal, MedicationDoseActionProposal } from '../../types/rhythm/integrations';
import { applyDose, applyRefill, pickDoseKey } from './doseMath';

/** When each dose is really due that day, after anchors and fasting. Undefined without a day context. */
export function dueMinuteOf(med: MedicationItem, ctx?: MedDayContext): ((key: string) => number) | undefined {
  if (!ctx) return undefined;
  const due = new Map(resolveMedicationDosesForDay(med, ctx).doses.map((d) => [d.originalTime24, doseAxisMin(d)]));
  return (key) => due.get(key) ?? 0;
}

/**
 * Last night's "before sleep" dose, tapped after midnight: the named dose, or without a name the one still open.
 * Undefined when the tap means today.
 */
export function lastNightDose(
  med: MedicationItem, todayIso: string, nowMin: number, ctx?: MedDayContext, doseKey?: string,
): { dateIso: string; doseKey: string } | undefined {
  if (!ctx) return undefined;
  for (const dose of resolveMedicationDosesForDay(med, { ...ctx, dateIso: undefined }).doses) {
    const key = dose.originalTime24;
    const dateIso = doseDateAt(med, dose, todayIso, nowMin);
    if (dateIso === todayIso || (doseKey !== undefined && doseKey !== key)) continue;
    if (doseKey === undefined && (isDoseTakenOn(med, dateIso, key) || med.skippedDoseLog?.[dateIso]?.includes(key))) continue;
    return { dateIso, doseKey: key };
  }
  // Decision #10: before wake-up, an untaken evening/untimed dose from yesterday belongs to last evening.
  const wakeMin = ctx.anchorCtx?.plan.dayStartMin;
  if (typeof wakeMin === 'number' && Number.isFinite(wakeMin) && nowMin < wakeMin) {
    const yesterday = addDaysIso(todayIso, -1);
    if (!isMedActiveOn(med, yesterday)) return undefined;
    const keys = medDoseKeys(med);
    const isEveningOrUntimed = (k: string) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(k);
      return !m || Number(m[1]) * 60 + Number(m[2]) >= 12 * 60;
    };
    const candidates = (doseKey !== undefined ? (keys.includes(doseKey) ? [doseKey] : []) : [...keys].reverse())
      .filter(isEveningOrUntimed);
    const open = candidates.find((k) => !isDoseTakenOn(med, yesterday, k) && !med.skippedDoseLog?.[yesterday]?.includes(k));
    if (open) return { dateIso: yesterday, doseKey: open };
  }
}

export function changeDose(target: MedicationItem, input: Parameters<typeof applyDose>[1]) {
  const earliestSafeAtMs = input.action === 'take' ? computeEarliestSafeDoseAtMs({ med: target }) : undefined;
  return { updated: applyDose(target, input), earliestSafeAtMs };
}

export function planDoseProposal(
  target: MedicationItem, act: MedicationActionProposal | MedicationDoseActionProposal,
  todayIso: string, at: Date, zone: string, context?: (date: string) => MedDayContext,
) {
  const alerts: { dose?: string; skip: boolean; warning?: number }[] = [];
  const unchanged = { updated: target, alerts };
  if (hasPrayerMutation(act)) return unchanged;
  if (act.operation === 'refill') {
    const packs = act.packs === undefined ? 1 : act.packs;
    if (!Number.isSafeInteger(packs) || packs < 1 || !target.packSize || target.packSize < 1) return unchanged;
    return { updated: applyRefill(target, packs * target.packSize, 'add'), alerts };
  }
  const nowMin = getNowMinutesInTimeZone(zone, at);
  const only = act.operation === 'mark_taken' && Array.isArray(act.times24) ? act.times24 : act.time24 !== undefined ? [act.time24] : [];
  const night = act.dateIso === undefined && only.length < 2
    ? lastNightDose(target, todayIso, nowMin, context?.(todayIso), only[0] ?? (medDoseKeys(target).length === 1 ? medDoseKeys(target)[0] : undefined)) : undefined;
  const dateIso = night?.dateIso ?? (act.dateIso === undefined ? todayIso : act.dateIso);
  if (typeof dateIso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)
    || !Number.isFinite(Date.parse(dateIso)) || new Date(dateIso).toISOString().slice(0, 10) !== dateIso
    || dateIso > todayIso || dateIso < addDaysIso(todayIso, 1 - DOSE_LOG_DAYS)) return unchanged;
  if (!['mark_taken', 'skip_dose', 'undo_dose'].includes(act.operation)) return unchanged;
  const action = act.operation === 'undo_dose' ? 'undo' : act.operation === 'skip_dose' ? 'skip' : 'take';
  if (action !== 'undo' && !isMedActiveOn(target, dateIso)) return unchanged;
  const keys = medDoseKeys(target);
  const ctx = context?.(dateIso);
  const skippedKeys = skippedDoseKeys(target, ctx);
  const past = dateIso !== todayIso && !night;
  if (act.operation === 'mark_taken' && act.times24 !== undefined && !Array.isArray(act.times24)) return unchanged;
  const named = act.operation === 'mark_taken' && act.times24?.length ? act.times24 : act.time24 !== undefined ? [act.time24] : [];
  const due = night ? night.doseKey : keys.length === 1 ? keys[0] : action === 'take' && !past
    ? pickDoseKey(target, todayIso, nowMin, skippedKeys, dueMinuteOf(target, ctx)) : undefined;
  const selected = named.length ? named : due ? [due] : [];
  if (!Array.isArray(selected) || selected.some(k => !keys.includes(k))) return unchanged;
  let updated = target;
  for (const doseKey of selected) {
    if (action !== 'undo' && skippedKeys.includes(doseKey)) continue;
    const takenAtMs = at.getTime();
    const dose = ctx && resolveMedicationDosesForDay(target, ctx).doses.find(d => d.originalTime24 === doseKey);
    const occurrenceKey = dose && medOccurrenceKey(target.id, dose, dateIso);
    const change = changeDose(updated, { dateIso, todayIso, doseKey, action, takenAtMs, skippedKeys, occurrenceKey });
    if (change.updated === updated) continue;
    // A backfill has no known tap time and must not cancel today's follow-up.
    updated = past && action === 'take'
      ? { ...change.updated, doseLedger: updated.doseLedger, doseFollowUp: updated.doseFollowUp } : change.updated;
    if (!past && action !== 'undo') alerts.push({
      dose: keys.length > 1 ? doseKey : undefined, skip: action === 'skip',
      warning: isDoseBeforeEarliestSafe(takenAtMs, change.earliestSafeAtMs) ? change.earliestSafeAtMs : undefined,
    });
  }
  return { updated, alerts };
}

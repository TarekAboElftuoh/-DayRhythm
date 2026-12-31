import { useMemo, useState } from 'react';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { prayerPreBuffer } from '../../../engines/prayer/prayerGuard';
import { PRAYER_DURATION_LABELS_AR } from '../../../engines/prayer/prayerWindows';
import { buildMedDayContext } from '../../../engines/rhythm/medDayContext';
import { medPrayerEdgeAnchor, resolveMedPrayerCollision } from '../../../engines/rhythm/medAnchorEdge';
import { formatDurationAr } from '../../../engines/rhythm/constants';
import { closeDosePairs, DOSE_SPACING_NOTE_AR, hasConsecutiveDays } from '../../../engines/rhythm/doseSpacing';
import { checkSmartScheduleConflict } from '../../../engines/rhythm/smartConflicts';
import type { DailyRhythmPlan, LifeProfile, MedDoseAnchor, MedicationActionProposal, MedicationItem, PrayerTimeItem, ScheduleBlock } from '../../../types/dayrhythm';
import { buildMedLockedIntervals, findLockedAt, minToT24, resolveRelease, t24ToMin } from '../../dashboard/medLockedAnchors';
import type { MedConflict, PrayerSide } from './ConflictPill';
import { draftDoseTime24, MAX_DOSES, parseMinimumDoseInterval, toAddInput, type MedAddInput } from './medDraft';

import { editedMedProposal, medicationFormIssue, snapMin, startDraft, withoutAnchor } from './medDraftSession';

interface MedDraftContext {
  todayIso: string;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  activeBlocks: ScheduleBlock[];
}

type UseMedDraftOptions = MedDraftContext & (
  | { mode: 'add'; med?: never }
  | { mode: 'edit'; med: MedicationItem }
);

type MedSavePayload =
  | { mode: 'add'; input: MedAddInput }
  | { mode: 'edit'; proposal: MedicationActionProposal };

function withoutClockRange(message: string): string {
  return message.replace(/\s*\([^()]*\d{1,2}:\d{2}[^()]*\)/g, '');
}

/** The sheet owns one draft for the duration of an add or edit session. */
export function useMedDraft({ mode, med, todayIso, prayers, plan, profile, activeBlocks }: UseMedDraftOptions) {
  const draftKey = med ? `edit:${med.id}` : mode;
  const [session, setSession] = useState(() => ({ key: draftKey, ...startDraft(med) }));
  const current = session.key === draftKey ? session : { key: draftKey, ...startDraft(med) };
  if (current !== session) setSession(current);
  const { initial, draft, pickerMin } = current;
  const fallbackTime24 = minToT24(pickerMin);
  const { times24, daysOfWeek, doseAnchors, minimumDoseIntervalMinutes } = draft;
  const locked = useMemo(
    () => buildMedLockedIntervals(prayers, { ...plan, wakeMin: plan.dayStartMin }, profile, activeBlocks),
    [prayers, plan, profile, activeBlocks]
  );
  const fastingContext = useMemo(
    () => buildMedDayContext({ dateIso: todayIso, prayers, plan, profile }),
    [todayIso, prayers, plan, profile]
  );
  const { anchorCtx } = fastingContext;

  const { conflicts, lockedConflict, suggestions, warnings } = useMemo(() => {
    const times = times24;
    const scheduled = [...new Set(times)].map((doseKey) => ({
      doseKey, time24: draftDoseTime24(doseKey, doseAnchors, anchorCtx),
    }));
    const conflicts: MedConflict[] = [];
    const suggestions = new Map<string, { from: string; to: string; anchor?: MedDoseAnchor }>();
    const warnings = new Set<string>();
    let lockedConflict: { time24: string; anchorLabel: string } | null = null;
    const check = (time24: string) => checkSmartScheduleConflict({
      time24, durationMinutes: 15, dateIso: todayIso, daysOfWeek, isOralMedication: true,
      prayers, plan, profile, occupiedBlocks: activeBlocks,
    });

    for (const { doseKey, time24 } of scheduled) {
      const min = t24ToMin(time24);
      if (min === null) continue;
      const hit = findLockedAt(min, locked);
      const result = check(time24);
      for (const warning of result.warnings) {
        warnings.add(times.length > 1 ? `(${formatTime24To12h(time24)}) ${warning}` : warning);
      }

      const suggestedMin = result.suggestedTime24 ? t24ToMin(result.suggestedTime24) : null;
      const availableTime = (candidate: number) => {
        const time = minToT24(candidate);
        const occupied = scheduled.some(({ doseKey: key, time24: effective }) =>
          t24ToMin(key) === candidate || t24ToMin(effective) === candidate);
        return !findLockedAt(candidate, locked) && !occupied
          ? time : null;
      };
      const prayerHit = anchorCtx && !Object.prototype.hasOwnProperty.call(doseAnchors, doseKey)
        ? resolveMedPrayerCollision(min, anchorCtx) : null;
      const prayer = prayerHit ? prayerHit.collidedPrayer : null;
      if (anchorCtx && prayerHit && prayer && prayer !== 'sunrise') {
        const id = `locked:${doseKey}`;
        const option = (side: PrayerSide, minute: number) => {
          const to = availableTime(minute);
          if (to) suggestions.set(`${id}:${side}`, { from: doseKey, to, anchor: medPrayerEdgeAnchor(prayer, side, anchorCtx) });
          return { time: formatTime24To12h(minToT24(minute)), disabled: !to };
        };
        const options = { before: option('before', prayerHit.beforeMin), after: option('after', prayerHit.afterMin) };
        const primary = options[prayerHit.chosenSide].disabled ? (prayerHit.chosenSide === 'before' ? 'after' : 'before') : prayerHit.chosenSide;
        const anchorLabel = `صلاة ${PRAYER_DURATION_LABELS_AR[prayer]}`;
        lockedConflict ??= { time24, anchorLabel };
        conflicts.push({ id, kind: 'locked', message: `الوقت محجوز: ${anchorLabel}`, prayerChoices: { prayer, primary, options } });
        continue;
      }
      const smartTime = suggestedMin === null ? null : availableTime(snapMin(suggestedMin));
      const safeTime = smartTime && !check(smartTime).hasConflict ? smartTime : null;
      if (hit) {
        lockedConflict ??= { time24, anchorLabel: withoutClockRange(hit.labelAr) };
        const releaseTime = safeTime ?? availableTime(resolveRelease(min, locked));
        const id = `locked:${doseKey}`;
        if (releaseTime) suggestions.set(id, { from: doseKey, to: releaseTime });
        conflicts.push({
          id, kind: 'locked', message: `الوقت محجوز: ${withoutClockRange(hit.labelAr)}`,
          suggestion: releaseTime ? formatTime24To12h(releaseTime) : undefined,
        });
      }
      result.warnings.forEach((warning, index) => {
        const id = `soft:${doseKey}:${index}`;
        const suggestion = !hit && index === 0 ? safeTime : null;
        if (suggestion) suggestions.set(id, { from: doseKey, to: suggestion });
        conflicts.push({
          id, kind: 'soft', message: withoutClockRange(warning),
          suggestion: suggestion ? formatTime24To12h(suggestion) : undefined,
        });
      });
    }
    const minutes = scheduled.flatMap(({ time24 }) => t24ToMin(time24) ?? []);
    for (const { from, to, gapMin } of closeDosePairs(minutes, parseMinimumDoseInterval(minimumDoseIntervalMinutes), hasConsecutiveDays(daysOfWeek))) {
      conflicts.push({ id: `spacing:${from}:${to}`, kind: 'soft', message: `${DOSE_SPACING_NOTE_AR} (${formatDurationAr(gapMin)})` });
    }
    conflicts.sort((a, b) => Number(b.kind === 'locked') - Number(a.kind === 'locked'));
    return { conflicts, lockedConflict, suggestions, warnings: [...warnings] };
  }, [times24, daysOfWeek, minimumDoseIntervalMinutes, doseAnchors, anchorCtx, locked, todayIso, prayers, plan, profile, activeBlocks]);
  const updateDraft = (update: (previous: typeof draft) => typeof draft) => {
    setSession((previous) => ({ ...previous, draft: update(previous.draft) }));
  };
  const changeField = <K extends keyof typeof draft>(field: K, value: (typeof draft)[K]) => {
    updateDraft((previous) => ({ ...previous, [field]: value }));
  };

  const changePickerMin = (min: number) => {
    setSession(previous => ({ ...previous, pickerMin: snapMin(min) }));
  };

  const removeDose = (time24: string) => {
    updateDraft((previous) => ({
      ...previous,
      times24: previous.times24.filter((time) => time !== time24),
      doseAnchors: withoutAnchor(previous.doseAnchors, time24),
    }));
  };

  const addDose = (time24: string, anchor?: MedDoseAnchor) => {
    const min = t24ToMin(time24);
    if (min === null) return;
    const doseMin = anchor ? min : resolveRelease(snapMin(min), locked);
    if (!anchor && findLockedAt(doseMin, locked)) return;
    const doseKey = anchor ? time24 : minToT24(doseMin);
    setSession((previous) => {
      const { draft } = previous;
      if (draft.times24.length >= MAX_DOSES || draft.times24.some((time) => t24ToMin(time) === doseMin)) return previous;
      return {
        ...previous,
        pickerMin: doseMin,
        draft: {
          ...draft,
          times24: [...draft.times24, doseKey],
          doseAnchors: anchor ? { ...draft.doseAnchors, [doseKey]: anchor } : draft.doseAnchors,
        },
      };
    });
  };

  const applySuggestion = (id: string, side?: PrayerSide) => {
    const suggestion = suggestions.get(side ? `${id}:${side}` : id);
    if (!suggestion) return;
    const { from, to, anchor } = suggestion;
    const min = t24ToMin(to);
    if (min === null || findLockedAt(min, locked)) return;
    setSession((previous) => {
      const times = previous.draft.times24;
      if (!times.includes(from)) return previous;
      if (times.some((time) => t24ToMin(time) === min)) return previous;
      return {
        ...previous,
        pickerMin: min,
        draft: {
          ...previous.draft,
          times24: anchor ? times : times.map((time) => time === from ? to : time),
          doseAnchors: anchor ? { ...previous.draft.doseAnchors, [from]: anchor } : withoutAnchor(previous.draft.doseAnchors, from),
        },
      };
    });
  };

  const allowUntimed = mode === 'edit' && initial.times24.length === 0;
  const issue = medicationFormIssue(draft, allowUntimed, lockedConflict?.anchorLabel);
  const canSave = !issue;
  const getSavePayload = (): MedSavePayload | null => {
    if (!canSave) return null;
    const ctx = { todayIso, fallbackTime24 };
    return mode === 'edit'
      ? { mode, proposal: editedMedProposal(med, initial, draft) }
      : { mode, input: toAddInput(draft, ctx) };
  };

  return {
    mode, med, draft, todayIso, pickerMin, fallbackTime24, fastingContext,
    anchorCtx, wakeMin: plan.dayStartMin, bedtimeMin: plan.bedtimeMin, prayerPreBuffer: prayerPreBuffer(profile),
    locked, lockedConflict, conflicts, warnings, canSave, issue, allowUntimed,
    updateDraft, changeField, changePickerMin, addDose, removeDose, applySuggestion, getSavePayload,
  };
}
export type MedDraftForm = ReturnType<typeof useMedDraft>;

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { prayerPreBuffer } from '../../../engines/prayer/prayerGuard';
import { buildMedDayContext } from '../../../engines/rhythm/medDayContext';
import { checkSmartScheduleConflict } from '../../../engines/rhythm/smartConflicts';
import type { DailyRhythmPlan, LifeProfile, MedDoseAnchor, MedicationActionProposal, MedicationItem, PrayerTimeItem, ScheduleBlock } from '../../../types/dayrhythm';
import { buildMedLockedIntervals, findLockedAt, minToT24, resolveRelease, t24ToMin } from '../../dashboard/medLockedAnchors';
import type { MedConflict } from './ConflictPill';
import { createEmptyDraft, draftDoseTime24, draftFromMed, isDraftDirty, MAX_DOSES, toAddInput, toUpdateProposal, type MedAddInput } from './medDraft';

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

function startDraft(med?: MedicationItem) {
  const initial = med ? draftFromMed(med) : createEmptyDraft();
  const initialPickerMin = snapMin(t24ToMin(initial.times24[0] ?? '') ?? 480);
  return { initial, draft: initial, initialPickerMin, pickerMin: initialPickerMin, settledPickerMin: initialPickerMin };
}

function snapMin(min: number): number {
  return Math.max(0, Math.min(1435, Math.round(min / 5) * 5));
}

function withoutClockRange(message: string): string {
  return message.replace(/\s*\([^()]*\d{1,2}:\d{2}[^()]*\)/g, '');
}

function withoutAnchor(anchors: Record<string, MedDoseAnchor>, time24: string) {
  if (!anchors[time24]) return anchors;
  const next = { ...anchors };
  delete next[time24];
  return next;
}

/** Mount per sheet session, or call reset when reopening the same medication. */
export function useMedDraft({ mode, med, todayIso, prayers, plan, profile, activeBlocks }: UseMedDraftOptions) {
  const draftKey = med ? `edit:${med.id}` : mode;
  const [session, setSession] = useState(() => ({ key: draftKey, ...startDraft(med) }));
  const current = session.key === draftKey ? session : { key: draftKey, ...startDraft(med) };
  if (current !== session) setSession(current);
  const { initial, draft, initialPickerMin, pickerMin, settledPickerMin } = current;
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearSettleTimer = () => {
    if (settleTimer.current !== null) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
  };
  useEffect(() => clearSettleTimer, []);
  const fallbackTime24 = minToT24(pickerMin);
  const { times24, daysOfWeek, doseAnchors } = draft;
  const settledFallback = times24.length === 0 ? minToT24(settledPickerMin) : '';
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
    const times = times24.length ? times24.slice(0, MAX_DOSES) : [settledFallback];
    const scheduled = [...new Set(times)].map((doseKey) => ({
      doseKey, time24: draftDoseTime24(doseKey, doseAnchors, anchorCtx),
    }));
    const conflicts: MedConflict[] = [];
    const suggestions = new Map<string, { from: string; to: string }>();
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
    conflicts.sort((a, b) => Number(b.kind === 'locked') - Number(a.kind === 'locked'));
    return { conflicts, lockedConflict, suggestions, warnings: [...warnings] };
  }, [times24, settledFallback, daysOfWeek, doseAnchors, anchorCtx, locked, todayIso, prayers, plan, profile, activeBlocks]);

  const updateDraft = (update: (previous: typeof draft) => typeof draft) => {
    setSession((previous) => ({ ...previous, draft: update(previous.draft) }));
  };

  const changeField = <K extends keyof typeof draft>(field: K, value: (typeof draft)[K]) => {
    updateDraft((previous) => ({ ...previous, [field]: value }));
  };

  const changePickerMin = (min: number, immediate = true) => {
    const nextMin = snapMin(min);
    clearSettleTimer();
    if (immediate) {
      setSession((previous) => ({ ...previous, pickerMin: nextMin, settledPickerMin: nextMin }));
      return;
    }
    setSession((previous) => ({ ...previous, pickerMin: nextMin }));
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      setSession((previous) => ({ ...previous, settledPickerMin: previous.pickerMin }));
    }, 250);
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
      clearSettleTimer();
      return {
        ...previous,
        pickerMin: doseMin,
        settledPickerMin: doseMin,
        draft: {
          ...draft,
          times24: [...draft.times24, doseKey],
          doseAnchors: anchor ? { ...draft.doseAnchors, [doseKey]: anchor } : draft.doseAnchors,
        },
      };
    });
  };

  const applySuggestion = (id: string) => {
    const suggestion = suggestions.get(id);
    if (!suggestion) return;
    const { from, to } = suggestion;
    const min = t24ToMin(to);
    if (min === null || findLockedAt(min, locked)) return;
    setSession((previous) => {
      const times = previous.draft.times24;
      if (!times.length) {
        return minToT24(previous.pickerMin) === from ? { ...previous, pickerMin: min } : previous;
      }
      if (!times.includes(from) || times.some((time) => t24ToMin(time) === min)) return previous;
      clearSettleTimer();
      return {
        ...previous,
        pickerMin: min,
        settledPickerMin: min,
        draft: {
          ...previous.draft,
          times24: times.map((time) => time === from ? to : time),
          doseAnchors: withoutAnchor(previous.draft.doseAnchors, from),
        },
      };
    });
  };

  const canSave = Boolean(draft.name.trim()) && !lockedConflict;
  const getSavePayload = (): MedSavePayload | null => {
    if (!canSave) return null;
    const ctx = { todayIso, fallbackTime24 };
    return mode === 'edit'
      ? { mode, proposal: toUpdateProposal(med, draft, ctx) }
      : { mode, input: toAddInput(draft, ctx) };
  };

  return {
    mode, med, draft, todayIso, pickerMin, fallbackTime24, fastingContext,
    anchorCtx, wakeMin: plan.dayStartMin, bedtimeMin: plan.bedtimeMin, prayerPreBuffer: prayerPreBuffer(profile),
    locked, lockedConflict, conflicts, warnings, canSave,
    isScrubbing: times24.length === 0 && pickerMin !== settledPickerMin,
    isDirty: isDraftDirty(draft, initial) || (times24.length === 0 && pickerMin !== initialPickerMin),
    reset: () => {
      clearSettleTimer();
      setSession({ key: draftKey, ...startDraft(med) });
    },
    updateDraft, changeField, changePickerMin, addDose, removeDose, applySuggestion, getSavePayload,
  };
}

export type MedDraftForm = ReturnType<typeof useMedDraft>;

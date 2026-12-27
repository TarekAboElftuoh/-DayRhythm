import { useDeferredValue, useEffect, useMemo } from 'react';
import { HABIT_EDIT_EVENT } from '../../engines/rhythm/habitOverlap';
import type { DynamicHabit } from '../../types/dayrhythm';
import {
  checkHabitYear, currentHabitYearEnv, isHabitTimingChanged, warmHabitYear, type HabitYearResult,
} from '../../engines/rhythm/habitYearCheck';
import { DRAFT_HABIT_ID } from '../../engines/rhythm/habitPriority';

/** The form's draft judged over the year, plus whether Save must be refused (same rule as the save guard). */
export function judgeHabitDraft(
  draft: DynamicHabit,
  saved: DynamicHabit | undefined,
  habits: DynamicHabit[]
): { year: HabitYearResult | null; blocked: boolean } {
  const env = currentHabitYearEnv();
  if (!env || (!draft.magnet && !draft.fixedTime24)) return { year: null, blocked: false };
  const year = checkHabitYear(draft, habits, env);
  const changed = !saved || isHabitTimingChanged(saved, draft);
  return { year, blocked: Boolean(year.blockedReasonAr) && changed };
}

/** Re-judges while the user drags, one render behind so the strip stays smooth. */
export function useHabitYearForm(draftKey: string, editingId: string | null, habits: DynamicHabit[], open: boolean) {
  useEffect(() => open ? warmHabitYear() : undefined, [open]);
  const deferredKey = useDeferredValue(draftKey);
  return useMemo(() => {
    if (!open) return { year: null, blocked: false };
    const draft = JSON.parse(deferredKey) as DynamicHabit;
    return judgeHabitDraft(draft, habits.find((h) => h.id === editingId), habits);
  }, [deferredKey, editingId, habits, open]);
}

/** The pencil of the timeline sheet opens the full form. */
export function useHabitEditRequest(habits: DynamicHabit[], open: (habit: DynamicHabit) => void): void {
  useEffect(() => {
    const onEdit = (ev: Event) => {
      const habit = habits.find((h) => h.id === (ev as CustomEvent<{ habitId?: string }>).detail?.habitId);
      if (habit) open(habit);
    };
    window.addEventListener(HABIT_EDIT_EVENT, onEdit);
    return () => window.removeEventListener(HABIT_EDIT_EVENT, onEdit);
  }, [habits, open]);
}

export const draftHabitId = (editingId: string | null): string => editingId ?? DRAFT_HABIT_ID;

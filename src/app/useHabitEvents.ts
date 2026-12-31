import { useEffect } from 'react';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { habitPauseForPlan, recordHabitCompletion } from '../engines/rhythm/habitPause';
import type { DynamicHabit } from '../types/rhythm/habits';
import type { HabitPause } from '../types/rhythm/waveOne';
import { archiveReplacedPause } from './archiveHabitPause';
import { HABIT_COMPLETE_EVENT, type habitCompleteDetail } from './completeAlertItem';
import { dismissHabitReminders } from './habitAlarmOccurrences';
import type { UseHabitHandlersParams } from './useHabitHandlers';

const HABIT_PAUSE_CHANGED_EVENT = 'dayrhythm:habit-pause-changed';
interface PauseChange { old?: HabitPause | null; next?: HabitPause | null }

/** Tells the habit list that a settings change is about to replace the pause. */
export function announceHabitPauseChange(old: HabitPause | null | undefined, next: HabitPause | null | undefined): void {
  if (old) window.dispatchEvent(new CustomEvent<PauseChange>(HABIT_PAUSE_CHANGED_EVENT, { detail: { old, next } }));
}

type CompleteDetail = Partial<ReturnType<typeof habitCompleteDetail>> & { atMs?: number };

export function useHabitEvents(
  p: Pick<UseHabitHandlersParams, 'activeTimeZone' | 'habitsRef' | 'lifeProfileRef' | 'dailyRhythmPlan'>,
  persistHabitsNext: (updater: (prev: DynamicHabit[]) => DynamicHabit[]) => void,
): void {
  // Habit alert "تم" (web card or native): complete the alarm's own day, else the day it was tapped. Idempotent.
  useEffect(() => {
    const onComplete = (ev: Event) => {
      const detail = (ev as CustomEvent<CompleteDetail>).detail;
      const habitId = detail?.habitId;
      if (!habitId) return;
      const today = getDateIsoInTimeZone(p.activeTimeZone);
      const tapIso = getDateIsoInTimeZone(p.activeTimeZone, new Date(detail.atMs || Date.now()));
      const own = detail.creditIso && detail.creditIso <= today ? detail : undefined;
      const doneIso = own?.creditIso ?? tapIso;
      const pause = habitPauseForPlan(p.lifeProfileRef?.current.habitPause, p.dailyRhythmPlan, today);
      persistHabitsNext((prev) => prev.map((h) => h.id === habitId ? recordHabitCompletion(h, doneIso, today, true, pause) : h));
      if (p.habitsRef.current.some((h) => h.id === habitId && h.completedDates.includes(doneIso))) {
        dismissHabitReminders(habitId, own?.occurrenceIso ?? doneIso, p.activeTimeZone);
      }
    };
    const onPauseChanged = (ev: Event) => {
      const { old, next } = (ev as CustomEvent<PauseChange>).detail;
      persistHabitsNext((prev) => archiveReplacedPause(prev, getDateIsoInTimeZone(p.activeTimeZone), old, next));
    };
    window.addEventListener(HABIT_COMPLETE_EVENT, onComplete);
    window.addEventListener(HABIT_PAUSE_CHANGED_EVENT, onPauseChanged);
    return () => {
      window.removeEventListener(HABIT_COMPLETE_EVENT, onComplete);
      window.removeEventListener(HABIT_PAUSE_CHANGED_EVENT, onPauseChanged);
    };
  }, [p.activeTimeZone, p.habitsRef, p.lifeProfileRef, p.dailyRhythmPlan, persistHabitsNext]);
}

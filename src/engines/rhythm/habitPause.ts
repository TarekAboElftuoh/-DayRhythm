import type { DynamicHabit } from '../../types/rhythm/habits';
import type { HabitConsistency30Day, HabitDayOutcome, HabitPause, HabitPauseKind, HabitWidgetState } from '../../types/rhythm/waveOne';
import { isHabitCadenceDue } from './habitSchedule';

export const HABIT_PAUSE_LABELS: Record<HabitPauseKind, string> = {
  travel: 'سفر',
  illness: 'مرض',
  fasting: 'صيام',
  rest: 'راحة',
};

export function shiftHabitDate(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

export function activeHabitPause(pause: HabitPause | null | undefined, date?: string): HabitPause | undefined {
  return date && pause && pause.startDate <= date && date <= pause.endDate ? pause : undefined;
}

/** An explicit "normal day" choice ends a fasting pause for that date only; earlier paused days stay paused. */
export function habitPauseForPlan(
  pause: HabitPause | null | undefined, plan: { fastingPauseLiftedIso?: string } | undefined, date?: string,
): HabitPause | null | undefined {
  if (pause?.kind !== 'fasting' || !date || plan?.fastingPauseLiftedIso !== date) return pause;
  return { ...pause, endDate: shiftHabitDate(date, -1) };
}

/** True when a profile pause or per-habit skipped outcome suppresses scheduling & alerts on `date`. */
export function isHabitPausedOrSkippedOn(
  habit: Pick<DynamicHabit, 'dayOutcomes'>,
  date?: string,
  pause?: HabitPause | null,
): boolean {
  if (!date) return false;
  return Boolean(activeHabitPause(pause, date)) || habit.dayOutcomes?.[date] === 'skipped';
}

export function habitPauseOrSkipReasonAr(
  habit: Pick<DynamicHabit, 'dayOutcomes'>,
  date?: string,
  pause?: HabitPause | null,
): string | null {
  if (!date) return null;
  const active = activeHabitPause(pause, date);
  if (active) return `متوقفة مؤقتاً (${HABIT_PAUSE_LABELS[active.kind]})`;
  if (habit.dayOutcomes?.[date] === 'skipped') return 'تم تخطي اليوم';
  return null;
}

function isScheduled(habit: DynamicHabit, date: string): boolean {
  return habit.status === 'active' && isHabitCadenceDue(habit, date, new Date(`${date}T00:00:00Z`).getUTCDay());
}

type HabitDayState = 'done' | 'due' | 'off' | HabitDayOutcome;

export function habitDayState(
  habit: DynamicHabit, date: string, today: string, pause?: HabitPause | null, fasting = false,
): HabitDayState {
  if (habit.completedDates.includes(date)) return 'done';
  const recorded = habit.dayOutcomes?.[date];
  if (recorded === 'skipped') return 'skipped';
  if (!isScheduled(habit, date) && recorded !== 'missed') return 'off';
  if (activeHabitPause(pause, date) || (fasting && (habit.skipOnFasting || habit.suhoorPolicy === 'skip-fasting'))) return 'skipped';
  return recorded === 'missed' || date < today ? 'missed' : 'due';
}

/** `isExcused` marks past days that never asked for the habit (see habitExcusedOn): they are not misses. */
export function habitConsistency(
  habit: DynamicHabit, today: string, pause?: HabitPause | null, isExcused?: (iso: string) => boolean,
): HabitConsistency30Day {
  let completedDays = 0;
  let dueDays = 0;
  for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
    const date = shiftHabitDate(today, -daysAgo);
    const state = habitDayState(habit, date, today, pause);
    if (state === 'missed' && isExcused?.(date)) continue;
    if (state === 'done') completedDays++;
    if (state === 'missed' || state === 'done') dueDays++;
  }
  return { windowEndDate: today, completedDays, dueDays };
}

export function habitConsistencyRatio({ completedDays, dueDays }: HabitConsistency30Day): number | null {
  return dueDays ? completedDays / dueDays : null;
}

export function recordHabitCompletion(
  habit: DynamicHabit, date: string, today: string, done: boolean, pause?: HabitPause | null,
): DynamicHabit {
  const completed = habit.completedDates.includes(date);
  if (completed === done || habit.dayOutcomes?.[date] === 'skipped' || (done && activeHabitPause(pause, date))) return habit;
  const completedDates = done
    ? [...habit.completedDates, date].sort().slice(-60)
    : habit.completedDates.filter((day) => day !== date);
  const next = { ...habit, completedDates };
  return { ...next, consistency30Day: habitConsistency(next, today, pause) };
}

export function habitWidgetState(
  habit: DynamicHabit, date: string, due: boolean, done: boolean, pause?: HabitPause, fasting = false,
): HabitWidgetState | undefined {
  if (habit.status !== 'active') return undefined;
  if (done || habit.completedDates.includes(date)) return due ? 'done' : undefined;
  if (activeHabitPause(pause, date) && (due || isScheduled(habit, date))) return 'paused';
  if (habitDayState(habit, date, date, undefined, fasting) === 'skipped') return 'skipped';
  return due ? 'due' : undefined;
}

export type HabitDayAction =
  | { kind: 'skip' | 'unskip' }
  | { kind: 'set-pause'; pause: HabitPause | null };

type HabitOutcomeAction =
  | { kind: 'skip' | 'unskip' }
  | { kind: 'archive-pause'; pause: HabitPause };

export function applyHabitDayAction(habit: DynamicHabit, today: string, action: HabitOutcomeAction, currentPause?: HabitPause | null): DynamicHabit {
  const dayOutcomes = { ...habit.dayOutcomes };
  if (action.kind === 'archive-pause') {
    for (let offset = 29; offset >= 1; offset--) {
      const date = shiftHabitDate(today, -offset);
      if (activeHabitPause(action.pause, date) && habitDayState(habit, date, today) === 'missed') dayOutcomes[date] = 'skipped';
    }
  } else if (action.kind === 'skip' && habitDayState(habit, today, today, currentPause) === 'due') {
    dayOutcomes[today] = 'skipped';
  } else if (action.kind === 'unskip' && dayOutcomes[today] === 'skipped') {
    delete dayOutcomes[today];
  }
  const next = { ...habit, dayOutcomes };
  if (JSON.stringify(dayOutcomes) === JSON.stringify(habit.dayOutcomes ?? {})) return habit;
  return { ...next, consistency30Day: habitConsistency(next, today, currentPause) };
}

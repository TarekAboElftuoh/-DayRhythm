import type { DynamicHabit } from '../../types/rhythm/habits';
import type { HabitPause } from '../../types/rhythm/waveOne';
import { isHabitPausedOrSkippedOn, shiftHabitDate } from './habitPause';
import { isHabitCadenceDue } from './habitSchedule';

/** Which day a habit alert belongs to, read from the alert itself. */
export interface HabitAlertDates {
  /** The habit's own day: the evening before for a bedtime habit that starts after midnight. */
  creditIso: string;
  /** The civil day it rang on; reminder keys are filed under this one. */
  occurrenceIso: string;
}

const DATE = String.raw`\d{4}-\d{2}-\d{2}`;
const KEY_TAIL = new RegExp(`^(?:@(${DATE}))?_(${DATE})_-?\\d+$`);
const ID_TAIL = new RegExp(`^(?:@(${DATE}))?_-?\\d+$`);
const ID_HEAD = new RegExp(`^habit_(${DATE})_`);

export function habitDatesFromAlert(
  habitId: string, alert: { occurrenceKey?: string; alarmId?: string },
): HabitAlertDates | undefined {
  const prefix = `habit_${habitId}`;
  const key = alert.occurrenceKey ?? '';
  const fromKey = key.startsWith(prefix) ? KEY_TAIL.exec(key.slice(prefix.length)) : null;
  if (fromKey) return { creditIso: fromKey[1] ?? fromKey[2], occurrenceIso: fromKey[2] };
  const id = alert.alarmId ?? '';
  const head = ID_HEAD.exec(id);
  if (!head || !id.startsWith(habitId, head[0].length)) return undefined;
  const tail = ID_TAIL.exec(id.slice(head[0].length + habitId.length));
  return tail ? { creditIso: tail[1] ?? head[1], occurrenceIso: head[1] } : undefined;
}

/** Decision #10: before wake-up, a manual habit tick credits yesterday if yesterday was due and incomplete. */
export function habitManualTickDate(
  habit: DynamicHabit, todayIso: string, nowMin: number, wakeMin?: number, pause?: HabitPause | null,
): string {
  if (typeof wakeMin !== 'number' || !Number.isFinite(wakeMin) || nowMin >= wakeMin) return todayIso;
  const yesterday = shiftHabitDate(todayIso, -1);
  if (habit.completedDates.includes(yesterday) || isHabitPausedOrSkippedOn(habit, yesterday, pause)) return todayIso;
  return isHabitCadenceDue(habit, yesterday, null) ? yesterday : todayIso;
}

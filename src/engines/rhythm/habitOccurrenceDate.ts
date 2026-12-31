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

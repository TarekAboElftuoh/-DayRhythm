import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';
import { medDateFromAlert } from '../engines/rhythm/medDayContext';
import { habitDatesFromAlert, type HabitAlertDates } from '../engines/rhythm/habitOccurrenceDate';

export const HABIT_COMPLETE_EVENT = 'dayrhythm:habit-complete-today';
export const DAYTASK_COMPLETE_EVENT = 'dayrhythm:daytask-complete';

/** Detail of `HABIT_COMPLETE_EVENT`. */
export const habitCompleteDetail = (habitId: string, dates?: HabitAlertDates) => ({ habitId, ...dates });

export interface CompleteAlertDeps {
  logWater: (occurrenceKey?: string) => void;
  /** `dateIso` is the alarm's own day, so a 23:00 dose confirmed after midnight logs to that day. */
  confirmMedication: (medicationId: string, doseTime24?: string, dateIso?: string) => void;
  /** `dates` come from the alarm: a habit confirmed after midnight counts for its own evening. */
  completeHabit: (habitId: string, dates?: HabitAlertDates) => void;
  completeDayTask: (dayTaskId: string) => void;
  completeBlock: (blockId: string) => void;
}

/** "تم": route one alert to the single engine that owns it. */
export function completeAlertItem(alert: PersistentAlertItem, d: CompleteAlertDeps): void {
  if (alert.isTest) return;
  // Synced / snoozed cards may only carry the blockId or occurrenceKey, so ids are derived from those too.
  const habitId =
    alert.habitId || (alert.blockId?.startsWith('habit_') ? alert.blockId.slice(6) : undefined);
  const dayTaskId = alert.dayTaskId || parseDayTaskAlarmId(alert.occurrenceKey);
  if (habitId) {
    const dates = habitDatesFromAlert(habitId, { occurrenceKey: alert.occurrenceKey, alarmId: alert.id });
    if (dates) d.completeHabit(habitId, dates);
    else d.completeHabit(habitId);
  }
  else if (alert.category === 'water' || alert.isHydration) {
    if (alert.occurrenceKey !== undefined) d.logWater(alert.occurrenceKey);
    else d.logWater();
  } else if (alert.medicationId) {
    const dateIso = medDateFromAlert({ occurrenceKey: alert.occurrenceKey, alarmId: alert.id });
    if (dateIso) d.confirmMedication(alert.medicationId, alert.medicationDoseTime24, dateIso);
    else d.confirmMedication(alert.medicationId, alert.medicationDoseTime24);
  }
  else if (dayTaskId) d.completeDayTask(dayTaskId);
  else if (alert.blockId) d.completeBlock(alert.blockId);
}

/** Android queued "تم" for a task / block alarm: same owner order as completeAlertItem. */
export function completeQueuedItem(
  item: { alarmId?: string; dayTaskId?: string; blockId?: string },
  d: Partial<Pick<CompleteAlertDeps, 'completeDayTask' | 'completeBlock'>>
): void {
  const dayTaskId = item.dayTaskId || parseDayTaskAlarmId(item.alarmId);
  if (dayTaskId) d.completeDayTask?.(dayTaskId);
  // A habit's pseudo-block is never a real block: the caller completes the habit.
  else if (item.blockId && !item.blockId.startsWith('habit_')) d.completeBlock?.(item.blockId);
}

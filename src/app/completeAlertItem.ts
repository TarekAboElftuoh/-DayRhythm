import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';
import { medDateFromAlert } from '../engines/rhythm/medDayContext';

export const HABIT_COMPLETE_EVENT = 'dayrhythm:habit-complete-today';
export const DAYTASK_COMPLETE_EVENT = 'dayrhythm:daytask-complete';

export interface CompleteAlertDeps {
  logWater: (occurrenceKey?: string) => void;
  /** `dateIso` is the alarm's own day, so a 23:00 dose confirmed after midnight logs to that day. */
  confirmMedication: (medicationId: string, doseTime24?: string, dateIso?: string) => void;
  completeHabit: (habitId: string) => void;
  completeDayTask: (dayTaskId: string) => void;
  completeGoogleTask: (taskId: string, taskListId: string, title: string) => void;
  completeBlock: (blockId: string) => void;
}

/** "تم": route one alert to the single engine that owns it. */
export function completeAlertItem(alert: PersistentAlertItem, d: CompleteAlertDeps): void {
  if (alert.isTest) return;
  // Synced / snoozed cards may only carry the blockId or occurrenceKey, so ids are derived from those too.
  const habitId =
    alert.habitId || (alert.blockId?.startsWith('habit_') ? alert.blockId.slice(6) : undefined);
  const dayTaskId = alert.dayTaskId || parseDayTaskAlarmId(alert.occurrenceKey);
  if (habitId) d.completeHabit(habitId);
  else if (alert.category === 'water' || alert.isHydration) {
    if (alert.occurrenceKey !== undefined) d.logWater(alert.occurrenceKey);
    else d.logWater();
  } else if (alert.medicationId) {
    const dateIso = medDateFromAlert({ occurrenceKey: alert.occurrenceKey, alarmId: alert.id });
    if (dateIso) d.confirmMedication(alert.medicationId, alert.medicationDoseTime24, dateIso);
    else d.confirmMedication(alert.medicationId, alert.medicationDoseTime24);
  }
  else if (dayTaskId) d.completeDayTask(dayTaskId);
  else if (alert.taskId && alert.taskListId) d.completeGoogleTask(alert.taskId, alert.taskListId, alert.title);
  else if (alert.blockId) d.completeBlock(alert.blockId);
}

/** Android queued "تم" for a task / block alarm: same owner order as completeAlertItem. */
export function completeQueuedItem(
  item: { alarmId?: string; dayTaskId?: string; taskId?: string; taskListId?: string; blockId?: string },
  d: Partial<Pick<CompleteAlertDeps, 'completeDayTask' | 'completeGoogleTask' | 'completeBlock'>>
): void {
  const dayTaskId = item.dayTaskId || parseDayTaskAlarmId(item.alarmId);
  if (dayTaskId) d.completeDayTask?.(dayTaskId);
  else if (item.taskId && item.taskListId) d.completeGoogleTask?.(item.taskId, item.taskListId, '');
  // A habit's pseudo-block is never a real block: the caller completes the habit.
  else if (item.blockId && !item.blockId.startsWith('habit_')) d.completeBlock?.(item.blockId);
}

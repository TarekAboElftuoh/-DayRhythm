import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';

export const HABIT_COMPLETE_EVENT = 'dayrhythm:habit-complete-today';
export const DAYTASK_COMPLETE_EVENT = 'dayrhythm:daytask-complete';

export interface CompleteAlertDeps {
  logWater: () => void;
  confirmMedication: (medicationId: string, doseTime24?: string) => void;
  completeHabit: (habitId: string) => void;
  completeDayTask: (dayTaskId: string) => void;
  completeGoogleTask: (taskId: string, taskListId: string, title: string) => void;
  completeBlock: (blockId: string) => void;
}

/** "تم": route one alert to the single engine that owns it. */
export function completeAlertItem(alert: PersistentAlertItem, d: CompleteAlertDeps): void {
  // Synced / snoozed cards may only carry the blockId or occurrenceKey, so ids are derived from those too.
  const habitId =
    alert.habitId || alert.fusion?.habitId || (alert.blockId?.startsWith('habit_') ? alert.blockId.slice(6) : undefined);
  const dayTaskId = alert.dayTaskId || parseDayTaskAlarmId(alert.occurrenceKey);
  if (habitId) d.completeHabit(habitId);
  else if (alert.category === 'water' || alert.isHydration) d.logWater();
  else if (alert.medicationId) d.confirmMedication(alert.medicationId, alert.medicationDoseTime24);
  else if (dayTaskId) d.completeDayTask(dayTaskId);
  else if (alert.taskId && alert.taskListId) d.completeGoogleTask(alert.taskId, alert.taskListId, alert.title);
  else if (alert.blockId) d.completeBlock(alert.blockId);
}

import type React from 'react';
import { stopContinuousAlert } from '../engines/audioEngine';
import { stopNativeAlerts } from '../utils/deviceHelpers';

export type SnoozeTarget = {
  blockId?: string;
  taskId?: string;
  habitId?: string;
  dayTaskId?: string;
  medicationId?: string;
  medicationDoseTime24?: string;
  occurrenceKey?: string;
};

/** Maps pending JS snooze timer ids to the scheduled item they belong to. */
export const snoozeTargetMap = new Map<number, SnoozeTarget>();

/** Cancels any pending JS snooze timers matching a deleted or completed block/task/medication. */
export function cancelSnoozeTimersForTarget(
  target: SnoozeTarget,
  snoozeTimersRef?: React.MutableRefObject<number[]>
): string[] {
  const cancelledKeys: string[] = [];
  for (const [timerId, meta] of snoozeTargetMap.entries()) {
    const matchesBlock = Boolean(target.blockId && meta.blockId === target.blockId);
    const matchesTask = Boolean(target.taskId && meta.taskId === target.taskId);
    const matchesHabit = Boolean(target.habitId && meta.habitId === target.habitId);
    const matchesDayTask = Boolean(target.dayTaskId && meta.dayTaskId === target.dayTaskId);
    const matchesMed = Boolean(
      target.medicationId &&
      meta.medicationId === target.medicationId &&
      (!target.medicationDoseTime24 || !meta.medicationDoseTime24 || meta.medicationDoseTime24 === target.medicationDoseTime24)
    );
    if (!matchesBlock && !matchesTask && !matchesHabit && !matchesDayTask && !matchesMed) continue;
    if (meta.occurrenceKey) cancelledKeys.push(meta.occurrenceKey);
    window.clearTimeout(timerId);
    snoozeTargetMap.delete(timerId);
    if (snoozeTimersRef) {
      snoozeTimersRef.current = snoozeTimersRef.current.filter((id) => id !== timerId);
    }
  }
  return cancelledKeys;
}

/** Cancels JS snooze timers and stops active audio/native alerts for a deleted or completed item. */
export function cancelTargetAlarms(
  target: { blockId?: string; taskId?: string },
  snoozeTimersRef?: React.MutableRefObject<number[]>
): void {
  cancelSnoozeTimersForTarget(target, snoozeTimersRef);
  stopContinuousAlert();
  stopNativeAlerts();
}

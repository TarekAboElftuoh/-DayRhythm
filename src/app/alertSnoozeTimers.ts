import type React from 'react';
import { stopContinuousAlert } from '../engines/audioEngine';
import { cancelNativeSnooze } from './nativeSnooze';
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

/** Maps pending snoozes to the item they belong to: JS timer ids, or negative ids for snoozes the phone holds. */
export const snoozeTargetMap = new Map<number, SnoozeTarget>();

/** Remembers a snooze the phone holds, so completing or moving its item still cancels it. */
export function trackNativeSnooze(target: SnoozeTarget): void {
  for (const [id, meta] of snoozeTargetMap) if (id < 0 && meta.occurrenceKey === target.occurrenceKey) snoozeTargetMap.delete(id);
  snoozeTargetMap.set(Math.min(0, ...snoozeTargetMap.keys()) - 1, target);
}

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
    if (timerId < 0) cancelNativeSnooze(meta.occurrenceKey);
    else window.clearTimeout(timerId);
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

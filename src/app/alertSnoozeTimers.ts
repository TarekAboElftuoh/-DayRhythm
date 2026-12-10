import type React from 'react';
import { stopContinuousAlert } from '../engines/audioEngine';
import { stopNativeAlerts } from '../utils/deviceHelpers';

export type SnoozeTarget = { blockId?: string; taskId?: string; habitId?: string; dayTaskId?: string };

/** Maps pending JS snooze timer ids to the scheduled item they belong to. */
export const snoozeTargetMap = new Map<number, SnoozeTarget>();

/** Cancels any pending JS snooze timers matching a deleted or completed block/task. */
export function cancelSnoozeTimersForTarget(
  target: SnoozeTarget,
  snoozeTimersRef?: React.MutableRefObject<number[]>
): void {
  for (const [timerId, meta] of snoozeTargetMap.entries()) {
    const matchesBlock = Boolean(target.blockId && meta.blockId === target.blockId);
    const matchesTask = Boolean(target.taskId && meta.taskId === target.taskId);
    const matchesHabit = Boolean(target.habitId && meta.habitId === target.habitId);
    const matchesDayTask = Boolean(target.dayTaskId && meta.dayTaskId === target.dayTaskId);
    if (!matchesBlock && !matchesTask && !matchesHabit && !matchesDayTask) continue;
    window.clearTimeout(timerId);
    snoozeTargetMap.delete(timerId);
    if (snoozeTimersRef) {
      snoozeTimersRef.current = snoozeTimersRef.current.filter((id) => id !== timerId);
    }
  }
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

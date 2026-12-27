import type { MutableRefObject } from 'react';
import type { ItemSlots } from './exactAlarms/calendarHabitAlarms';
import { buildOccurrenceKey } from './alarmOccurrenceGuard';
import { removeQueuedAlerts } from './alertQueue';
import { cancelSnoozeTimersForTarget } from './alertSnoozeTimers';
import { closeNativeCard } from '../utils/deviceHelpers';

export function purgeStaleSlots(
  previous: ItemSlots,
  next: ItemSlots,
  dateIso: string,
  snoozeTimersRef: MutableRefObject<number[]>
): void {
  const prefix = new RegExp(`^(event|daytask)_${dateIso}_`);
  const nextByKey: Readonly<Record<string, string | undefined>> = next;
  for (const [key, oldId] of Object.entries(previous)) {
    if (!oldId || nextByKey[key] === oldId) continue;
    const match = prefix.exec(oldId);
    if (!match) continue;
    const id = key.slice(match[1].length + 1);
    const event = match[1] === 'event';
    const target = event ? { blockId: id } : { dayTaskId: id };
    const occurrenceKey = buildOccurrenceKey(event ? id : key, dateIso, Number(oldId.slice(oldId.lastIndexOf('_') + 1)));
    cancelSnoozeTimersForTarget(target, snoozeTimersRef);
    removeQueuedAlerts((item) => item.occurrenceKey
      ? item.occurrenceKey === occurrenceKey
      : (event ? item.blockId === id : item.dayTaskId === id));
    closeNativeCard(occurrenceKey);
    window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', {
      detail: { remote: true, action: 'reschedule', occurrenceKey, ...target },
    }));
  }
}

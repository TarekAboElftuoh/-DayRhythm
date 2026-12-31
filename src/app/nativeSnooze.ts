/** Snoozes held by the phone's own exact alarms. Older APKs lack the calls: the page timer covers those. */
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { getAndroidBridge } from '../services/nativeBridgeTypes';

/** True when the phone took over the repeat. An alert without a key cannot be cancelled later, so it stays here. */
export function scheduleNativeSnooze(item: PersistentAlertItem, minutes: number): boolean {
  const bridge = getAndroidBridge();
  if (!item.occurrenceKey || !bridge?.snoozeAlert || !bridge.cancelSnoozedAlert) return false;
  try {
    bridge.snoozeAlert(JSON.stringify({
      // Not a schedule id: a refresh drops past water and reminder ids, and would drop this repeat with them.
      alarmId: `repeat_${item.occurrenceKey}`, occurrenceKey: item.occurrenceKey, minutes,
      kind: item.category, title: `${item.emoji} ${item.title}`, body: item.description || item.sourceLabel,
      medicationId: item.medicationId || '', doseTime24: item.medicationDoseTime24 || '',
      ...(item.earliestSafeDoseAtMs !== undefined && { earliestSafeDoseAtMs: item.earliestSafeDoseAtMs }),
      soundFamily: item.soundFamily || '', sourceLabel: item.sourceLabel, muted: item.soundRule === 'vibrate',
      habitId: item.habitId || '', dayTaskId: item.dayTaskId || '', blockId: item.blockId || '',
      taskId: item.taskId || '', taskListId: item.taskListId || '',
    }));
    return true;
  } catch {
    return false;
  }
}

/** `ref`: the occurrence key, or `date:medicationId:doseKey` for a dose logged without its alert. */
export function cancelNativeSnooze(ref: string | undefined): void {
  if (!ref) return;
  try { getAndroidBridge()?.cancelSnoozedAlert?.(ref); } catch { /* ignore Android bridge errors */ }
}

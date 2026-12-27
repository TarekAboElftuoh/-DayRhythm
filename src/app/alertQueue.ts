import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { SoundRepeatSetting } from '../types/dayrhythm';
import { isOccurrenceDismissed } from './alarmOccurrenceGuard';

export interface QueuedAlertEntry {
  item: PersistentAlertItem;
  repeatCount?: SoundRepeatSetting;
  isRemoteSignal?: boolean;
  bypassSanctuary?: boolean;
  /** Custom presenter (smart charge); normal alerts go through presentAudioAlert. */
  present?: (item: PersistentAlertItem) => void;
}

/** FIFO of alerts waiting behind the displayed card (one app instance per window). */
const queue: QueuedAlertEntry[] = [];

const isCharge = (item: PersistentAlertItem) => item.id.startsWith('charge_');

/** Same occurrence (or another charge cycle) replaces its queued twin instead of stacking. */
export function enqueueAlert(entry: QueuedAlertEntry): void {
  const at = queue.findIndex((q) =>
    isCharge(entry.item)
      ? isCharge(q.item)
      : (q.item.occurrenceKey || q.item.id) === (entry.item.occurrenceKey || entry.item.id)
  );
  if (at >= 0) queue[at] = entry;
  else queue.push(entry);
}

/** Next alert that was not dismissed (here or remotely) while it waited. */
export function takeNextAlert(): QueuedAlertEntry | undefined {
  let next = queue.shift();
  while (next && isOccurrenceDismissed(next.item.occurrenceKey)) next = queue.shift();
  return next;
}

export function removeQueuedAlerts(match: (item: PersistentAlertItem) => boolean): void {
  for (let i = queue.length - 1; i >= 0; i--) {
    if (match(queue[i].item)) queue.splice(i, 1);
  }
}

export function queuedAlertCount(): number {
  return queue.length;
}

export function queuedAlerts(): PersistentAlertItem[] {
  return queue.map((q) => q.item);
}

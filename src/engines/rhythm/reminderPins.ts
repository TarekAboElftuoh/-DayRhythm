/** Grid pins of reminder-only habits: no column, no time, nothing pushed; same-minute reminders share a pin. */
import type { DayTimelinePlacedItem } from './timelineTypes';

export const isReminderItem = (item: Pick<DayTimelinePlacedItem, 'habit'>): boolean => item.habit?.reminderOnly === true;

export interface ReminderPinGroup {
  startMin: number;
  items: DayTimelinePlacedItem[];
}

export function groupReminderPins(placed: readonly DayTimelinePlacedItem[]): ReminderPinGroup[] {
  const byMinute = new Map<number, DayTimelinePlacedItem[]>();
  for (const item of placed) {
    if (!isReminderItem(item)) continue;
    byMinute.set(item.startMin, [...(byMinute.get(item.startMin) ?? []), item]);
  }
  return [...byMinute].sort(([a], [b]) => a - b).map(([startMin, items]) => ({ startMin, items }));
}

/** "+1" beside the first name when others share its minute. */
export const pinExtraLabel = (count: number): string => (count > 1 ? `+${count - 1}` : '');

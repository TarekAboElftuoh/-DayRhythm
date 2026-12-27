/**
 * Reminder-only habits (تذكير فقط): a point in time. The stored `durationMin` is never touched, so switching
 * back to a timed habit restores it; link, gap, days, history and id stay as they are.
 */
import type { DynamicHabit } from '../../types/dayrhythm';
import { formatMinutes12h } from '../prayerEngine';

type Flag = Pick<DynamicHabit, 'reminderOnly'>;

export const isReminderHabit = (habit: Flag | null | undefined): boolean => habit?.reminderOnly === true;

/** Minutes the habit occupies: none for a reminder. */
export const habitSpanMin = (habit: Flag, durationMin: number): number => (isReminderHabit(habit) ? 0 : durationMin);

/** "🔔 تذكير · 04:15 ص" */
export const reminderLabelAr = (startMin?: number | null): string =>
  startMin == null ? '🔔 تذكير' : `🔔 تذكير · ${formatMinutes12h(startMin, 'ar')}`;

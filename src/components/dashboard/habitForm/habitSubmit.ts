import type { DailyRhythmPlan, DynamicHabit, HabitMagnet, PrayerTimeItem } from '../../../types/dayrhythm';
import { magnetBackupAnchor } from '../../../engines/rhythm/habitMagnet';
import { splitLeadingEmoji } from '../../../services/api/blockDisplay';
import { dialAnchorAt, parseMin } from './radialDialMath';

/** A saved biweekly habit keeps its week start (none stored = Sunday); a new one starts on Saturday. */
export const biweeklyWeekStartOf = (saved: DynamicHabit | undefined): 0 | 6 =>
  saved?.cadence === 'biweekly' ? (saved.biweeklyWeekStart ?? 0) : 6;

/** An emoji alone is not a name. */
export const hasHabitName = (title: string): boolean => Boolean(splitLeadingEmoji(title, '').cleanTitle);

/** The title to store. An emoji the user typed in place of the saved one is theirs; a second one is never added. */
export function habitSaveTitle(typed: string, savedTitle: string | undefined, autoEmoji: string): string {
  const clean = typed.trim();
  const lead = splitLeadingEmoji(clean, '').emoji;
  if (lead && lead !== splitLeadingEmoji(savedTitle ?? '', '').emoji) return clean;
  const body = clean.slice(lead.length).trim();
  return autoEmoji && body ? `${autoEmoji} ${body}` : clean;
}

/** A closing sheet stays tappable while it animates out, so only the first save counts. */
export function claimSubmit(open: { current: boolean }): boolean {
  if (!open.current) return false;
  open.current = false;
  return true;
}

/** The form fields of the year check's "nearest working time". */
export function suggestionFields(
  s: Partial<Pick<DynamicHabit, 'magnet' | 'fixedTime24'>>, prayers: PrayerTimeItem[], plan: DailyRhythmPlan
) {
  if (s.magnet) return { magnet: s.magnet, anchor: magnetBackupAnchor(s.magnet), fixedTime24: '' };
  const min = parseMin(s.fixedTime24 ?? '');
  if (!s.fixedTime24 || min === null) return null;
  return { magnet: null, anchor: dialAnchorAt(min, prayers, plan), fixedTime24: s.fixedTime24 };
}

/** A range habit lasts today's gap; null when its own duration applies. */
export function rangedDurationMin(
  magnet: HabitMagnet | null, slot: { startMin: number; endMin: number; blocked?: unknown } | undefined
): number | null {
  return magnet?.untilPeriod && slot && !slot.blocked && slot.endMin > slot.startMin ? slot.endMin - slot.startMin : null;
}

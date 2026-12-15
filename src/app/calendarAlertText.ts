import type { ScheduleBlock } from '../types/dayrhythm';
import { dedupeAlertBody } from '../components/alertNameDedupe';
import { cleanCalendarText, splitLeadingEmoji } from '../services/api/blockDisplay';

export function calendarAlertText(block: Pick<ScheduleBlock, 'categoryAr' | 'emojiPair' | 'description'>) {
  const { emoji, cleanTitle } = splitLeadingEmoji(cleanCalendarText(block.categoryAr), block.emojiPair || '📅');
  const desc = cleanCalendarText(block.description || '');
  const { cleanTitle: plainDesc } = splitLeadingEmoji(desc, '');
  return {
    emoji,
    title: cleanTitle || 'موعد في التقويم',
    description: cleanTitle && plainDesc.startsWith(cleanTitle) ? '' : dedupeAlertBody(desc, cleanTitle).slice(0, 220),
  };
}

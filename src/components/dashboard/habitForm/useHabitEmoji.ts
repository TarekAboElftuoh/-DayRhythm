import { useAutoEmoji } from '../../../hooks/useAutoEmoji';
import { splitLeadingEmoji } from '../../../services/api/blockDisplay';

function buildEmojiQuery(title: string, savedTitle?: string): string {
  if (savedTitle === undefined) return title;
  if (title === savedTitle) return '';
  const savedLead = splitLeadingEmoji(savedTitle, '').emoji;
  const trimmed = title.trimStart();
  if (savedLead && trimmed.startsWith(savedLead)) {
    return trimmed.slice(savedLead.length).trimStart();
  }
  return title;
}

/** Auto emoji for a habit; active while open, stripping the original leading emoji when renaming. */
export function useHabitEmoji(title: string, open: boolean, savedTitle?: string): string {
  const query = buildEmojiQuery(title, savedTitle);
  return useAutoEmoji(query, { active: open }).emoji;
}

/**
 * Emoji → accent hex color. Port of DayRhythmSyncService.resolveEmojiAccentColor (Java) so the
 * web UI and the native capsule/alert card tint the same emoji identically.
 */
const DEFAULT_ACCENT = '#38BDF8';

const ACCENT_GROUPS: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
  ['#38BDF8', ['💧', '💦', '🥤']],
  ['#F59E0B', ['☀', '🌅', '🌄', '🌞']],
  ['#F97316', ['🌇', '🌆']],
  ['#10B981', ['🕌', '📿', '🕋', '🌙', '🤲']],
  ['#22C55E', ['🏃', '💪', '🏋', '🚶']],
  ['#EC4899', ['💊', '🩺', '💉']],
  ['#6366F1', ['📅', '📆', '🗓', '☑', '✅']],
  ['#4ADE80', ['⚡', '🔋']],
];

const ACCENT_BY_EMOJI = new Map<string, string>(
  ACCENT_GROUPS.flatMap(([hex, list]) => list.map((e) => [e, hex] as const))
);

const EMOJI_RE = /\p{Extended_Pictographic}/u;

/** First emoji of the string with variation selectors stripped; '' when none. */
function firstEmoji(raw: string): string {
  const m = (raw ?? '').replace(/\uFE0F/g, '').match(EMOJI_RE);
  return m ? m[0] : '';
}

/** Hex accent (#RRGGBB) for an emoji; unknown/empty falls back to sky blue like the native side. */
export function resolveEmojiAccentColor(emoji: string): string {
  return ACCENT_BY_EMOJI.get(firstEmoji(emoji)) ?? DEFAULT_ACCENT;
}

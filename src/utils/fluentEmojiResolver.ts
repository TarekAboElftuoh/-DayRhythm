import { FLUENT_3D_KEYS, keyToEmoji } from './fluentEmojiKeys';

const rawBase = import.meta.env.BASE_URL || '/';
const BASE_URL = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

export const DEFAULT_BUNDLED_EMOJI = '📍';

const VARIANT_MAP: Record<string, string> = {
  '☀': '☀️',
  '✔': '✅',
  '☑': '☑️',
  '\u{1F5D3}': '\u{1F5D3}\uFE0F',
  '⚡': '⚡',
  '\u{1F54B}': '\u{1F54C}',
  '\u{1F4FF}': '\u{1F54C}',
  '\u{1F4A6}': '\u{1F4A7}',
  '\u{1F964}': '\u{1F4A7}',
  '\u{1F489}': '\u{1F48A}',
  '\u{1F304}': '\u{1F305}',
  '\u{1F306}': '\u{1F307}',
  '\u{1F31E}': '☀️',
  '\u{1F4C6}': '\u{1F4C5}',
  '📌': '📍',
  '🧲': '🔗',
};

const COERCE_ALIASES: Record<string, string> = {
  '🏦': '💼',
  '🛒': '📦',
  '🎉': '✨',
  '🧘': '😌',
  '🚗': '✈️',
  '🧾': '📈',
  '💰': '📈',
  '🎹': '🎧',
  '🎵': '🎧',
  '🎶': '🎧',
  '👨‍👩‍👧': '🤝',
  '👪': '🤝',
  '🏠': '🛋️',
  '🛒️': '📦',
  '📝': '✏️',
  '📋': '☑️',
  '📆': '📅',
  '🌞': '☀️',
  '🌙': '🌙',
  '💡': '✨',
  '🎯': '🎯',
};

const SKIN_TONE_RE = /[\u{1F3FB}-\u{1F3FF}]/gu;
const EMOJI_SEQ_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu;

function stripVariationSelectors(raw: string): string {
  return raw.replace(/\uFE0F/g, '');
}

function toCodepointKey(value: string): string {
  return [...value]
    .map((c) => c.codePointAt(0)?.toString(16).toLowerCase())
    .filter(Boolean)
    .join('-');
}

function baseCodepointKey(value: string): string {
  const firstSegment = value.split('\u200D')[0] ?? '';
  const cleaned = stripVariationSelectors(firstSegment.replace(SKIN_TONE_RE, ''));
  const firstChar = [...cleaned][0];
  const cp = firstChar?.codePointAt(0);
  return cp !== undefined ? cp.toString(16).toLowerCase() : '';
}

function lookupKey(candidate: string): string | null {
  return candidate && FLUENT_3D_KEYS.has(candidate) ? candidate : null;
}

/**
 * Resolves any emoji or asset key to its bundled Fluent 3D key (110 assets) or `null`.
 * Fallback chain: full key -> strip FE0F -> base codepoint (drop ZWJ tail & skin tones) -> null.
 */
export function emojiKeyFor(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (FLUENT_3D_KEYS.has(lower)) return lower;

  const stripped = stripVariationSelectors(trimmed);
  const canonical = VARIANT_MAP[stripped] ?? trimmed;
  const canonicalStripped = stripVariationSelectors(canonical);

  return (
    lookupKey(toCodepointKey(canonical)) ??
    lookupKey(toCodepointKey(canonicalStripped)) ??
    lookupKey(baseCodepointKey(canonical)) ??
    null
  );
}

/** Coerces any emoji into one guaranteed to be in the bundled 110 Fluent 3D set. */
export function coerceToBundled(raw: string | undefined | null, fallback = DEFAULT_BUNDLED_EMOJI): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const stripped = stripVariationSelectors(trimmed);
  const mapped = VARIANT_MAP[stripped] ?? COERCE_ALIASES[stripped] ?? COERCE_ALIASES[trimmed] ?? trimmed;
  const key = emojiKeyFor(mapped);
  if (key) {
    const base = VARIANT_MAP[stripped] ?? COERCE_ALIASES[stripped] ?? COERCE_ALIASES[trimmed];
    if (base) return base;
    // Keep clean glyph if full/FE0F-stripped matches, otherwise return base bundled glyph.
    const direct = lookupKey(toCodepointKey(mapped)) ?? lookupKey(toCodepointKey(stripVariationSelectors(mapped)));
    return direct ? mapped : keyToEmoji(key);
  }
  return fallback;
}

export function resolveFluentEmoji(raw: string): {
  canonical: string;
  assetUrl: string | null;
} {
  if (!raw) return { canonical: '', assetUrl: null };
  const trimmed = raw.trim();
  const stripped = stripVariationSelectors(trimmed);
  const canonical = VARIANT_MAP[stripped] ?? trimmed;
  const key = emojiKeyFor(canonical);
  return {
    canonical,
    assetUrl: key ? `${BASE_URL}fluent-3d/${key}.png` : null,
  };
}

export function resolveFluentEmojiString(raw: string, maxEmojis = 2): string {
  if (!raw) return '';
  let count = 0;
  return raw.replace(EMOJI_SEQ_RE, (match) => {
    if (count >= maxEmojis) return match;
    count++;
    return resolveFluentEmoji(match).canonical;
  });
}

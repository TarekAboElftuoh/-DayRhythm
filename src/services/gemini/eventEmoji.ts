import { getGeminiApiKey, markModelUnavailable, resolveGeminiModelOrder, withModelConfig } from './config';
import {
  SOUND_FAMILIES,
  isSoundFamily,
  resolveSoundFamily,
  type SoundFamily,
} from '../../engines/audio/soundRegistry';

const GEMINI_EMOJI_TIMEOUT_MS = 2500;
const EMOJI_RE = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*/u;

const MAX_MODEL_ATTEMPTS = 3;
const LS_EMOJI_CACHE = 'dr.emojiCache.v1';
const CACHE_MAX = 300;
let emojiCache: Map<string, string> | null = null;

/** Normalized cache key: trimmed, whitespace-collapsed, lowercase. */
export const emojiCacheKey = (title: string): string => title.trim().replace(/\s+/g, ' ').toLowerCase();

function loadCache(): Map<string, string> {
  if (emojiCache) return emojiCache;
  emojiCache = new Map();
  try {
    const raw = localStorage.getItem(LS_EMOJI_CACHE);
    if (raw) for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, string>)) emojiCache.set(k, v);
  } catch { /* ignore corrupt cache */ }
  return emojiCache;
}

/** 0ms lookup of a previously resolved emoji for this title. */
export function getCachedEventEmoji(title: string): string | null {
  return loadCache().get(emojiCacheKey(title)) ?? null;
}

function cacheSet(title: string, emoji: string): void {
  const key = emojiCacheKey(title);
  if (!key) return;
  const c = loadCache();
  c.delete(key);
  c.set(key, emoji);
  if (c.size > CACHE_MAX) c.delete(c.keys().next().value as string);
  try { localStorage.setItem(LS_EMOJI_CACHE, JSON.stringify(Object.fromEntries(c))); } catch { /* quota */ }
}

export interface EventEmojiPick {
  emoji: string;
  soundFamily: SoundFamily;
}

const LOCAL_EMOJI_RULES: Array<[RegExp, string]> = [
  [/دكتور|طبيب|عيادة|صيدلية|مستشفى|كشف|تحليل|أسنان/, '🩺'],
  [/اجتماع|شغل|مكتب|ميتنج|مقابلة|عمل/, '💼'],
  [/رياض|جيم|تمرين|كرة|جري/, '🏋️'],
  [/مذاكرة|امتحان|محاضرة|درس|كورس/, '📚'],
  [/غداء|عشا|فطار|أكل|قهوة|مطعم/, '🍽️'],
  [/صلاة|مسجد|جمعة|قرآن|قران/, '🕌'],
  [/مكالمة|اتصال/, '📞'],
  [/سفر|طيران|مطار|رحلة/, '✈️'],
  [/تسوق|شراء|سوبر ماركت/, '🛒'],
  [/حفلة|عيد|مناسبة|صديق/, '🎉'],
];

/** Instant offline fallback: keyword → emoji. Never blocks, never hits the network. */
export function localEventEmoji(title: string): string {
  for (const [re, emoji] of LOCAL_EMOJI_RULES) {
    if (re.test(title)) return emoji;
  }
  return '📌';
}

/** Parses the Gemini reply. Accepts the JSON object, or a bare emoji as a fallback. */
function parseEmojiPick(text: string): EventEmojiPick | null {
  let emojiSource = text;
  let rawFamily: unknown;
  const json = text.match(/\{[\s\S]*\}/);
  if (json) {
    try {
      const obj = JSON.parse(json[0]) as { emoji?: unknown; soundFamily?: unknown };
      if (typeof obj.emoji === 'string') emojiSource = obj.emoji;
      rawFamily = obj.soundFamily;
    } catch {
      // not JSON: keep scanning the raw text for an emoji
    }
  }
  const match = emojiSource.match(EMOJI_RE);
  if (!match) return null;
  const emoji = match[0];
  const soundFamily = isSoundFamily(rawFamily) ? rawFamily : resolveSoundFamily({ emoji });
  return { emoji, soundFamily };
}

export async function requestGeminiText(
  prompt: string,
  signal: AbortSignal,
  opts: { maxOutputTokens?: number; timeoutMs?: number } = {}
): Promise<string | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey || typeof navigator === 'undefined' || !navigator.onLine) return null;
  const models = resolveGeminiModelOrder('fast').slice(0, MAX_MODEL_ATTEMPTS);

  for (const model of models) {
    if (signal.aborted) return null;
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    signal.addEventListener('abort', onAbort);
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? GEMINI_EMOJI_TIMEOUT_MS);
    try {
      const body = withModelConfig(
        {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0, maxOutputTokens: opts.maxOutputTokens ?? 64 },
        },
        model,
        'fast',
        true
      );
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        }
      );
      if (!res.ok) {
        markModelUnavailable(model);
        continue; // dead/limited model: try the next fast one
      }
      const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
    } catch {
      if (signal.aborted) return null;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    }
  }
  return null;
}

/**
 * Asks the fastest Gemini model for one emoji plus a sound family. Resolves null on any
 * failure (no key, offline, timeout, abort, bad reply) so the caller keeps its fallback.
 */
export async function pickEventEmojiAndSoundWithGemini(
  title: string,
  signal: AbortSignal
): Promise<EventEmojiPick | null> {
  const text = await requestGeminiText(
    `Reply with ONLY a JSON object: {"emoji": "<exactly one emoji>", "soundFamily": "<one of: ${SOUND_FAMILIES.join(', ')}>"} ` +
      `that best fits this calendar event title. No other text.\nTitle: ${title}`,
    signal
  );
  if (!text) return null;
  const pick = parseEmojiPick(text);
  if (pick) cacheSet(title, pick.emoji);
  return pick;
}

/** Emoji-only variant (forms, tasks): cached, lightweight prompt without the sound list. */
export async function pickEventEmojiWithGemini(title: string, signal: AbortSignal): Promise<string | null> {
  const cached = getCachedEventEmoji(title);
  if (cached) return cached;
  const text = await requestGeminiText(
    `Reply with exactly one emoji that best fits this title. No other text.\nTitle: ${title}`,
    signal
  );
  const emoji = text?.match(EMOJI_RE)?.[0] ?? null;
  if (emoji) cacheSet(title, emoji);
  return emoji;
}

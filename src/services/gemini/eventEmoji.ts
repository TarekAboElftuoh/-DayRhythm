import { emojiCacheKey, localEventEmoji } from '../../utils/emojiRules';
import { BUNDLED_FLUENT_EMOJIS } from '../../utils/fluentEmojiKeys';
import { coerceToBundled } from '../../utils/fluentEmojiResolver';
import { getGeminiApiKey, markModelUnavailable, resolveGeminiModelOrder, withModelConfig } from './config';

const BUNDLED_PICKER_LIST = BUNDLED_FLUENT_EMOJIS.join(' ');

const GEMINI_EMOJI_TIMEOUT_MS = 2500;
const EMOJI_RE = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*/u;

const MAX_MODEL_ATTEMPTS = 3;
const LS_EMOJI_CACHE = 'dr.emojiCache.v1';
const CACHE_MAX = 300;
let emojiCache: Map<string, string> | null = null;

function loadCache(): Map<string, string> {
  if (emojiCache) return emojiCache;
  emojiCache = new Map();
  try {
    const raw = localStorage.getItem(LS_EMOJI_CACHE);
    if (raw) for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, string>)) emojiCache.set(k, v);
  } catch { /* ignore corrupt cache */ }
  return emojiCache;
}

/** 0ms lookup of a previously resolved emoji for this title (coerced to bundled without rewriting storage). */
export function getCachedEventEmoji(title: string): string | null {
  const cached = loadCache().get(emojiCacheKey(title));
  return cached ? coerceToBundled(cached) : null;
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

async function requestGeminiText(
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
        // Only a model that no longer exists is skipped for 24 h; "busy" / rate limits pass.
        if (res.status === 404) markModelUnavailable(model);
        continue;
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

const inFlight = new Map<string, Promise<string | null>>();

/**
 * Emoji-only variant (forms, tasks): cached, lightweight prompt without the sound list. One shared request per title
 * that no caller can cancel, so an answer arriving after a save is still used.
 */
export function pickEventEmojiWithGemini(title: string): Promise<string | null> {
  const cached = getCachedEventEmoji(title);
  if (cached) return Promise.resolve(cached);
  const key = emojiCacheKey(title);
  let pending = inFlight.get(key);
  if (!pending) {
    pending = requestGeminiText(
      `Reply with exactly one emoji from this list that best fits this title. No other text.\nAllowed: ${BUNDLED_PICKER_LIST}\nTitle: ${title}`,
      new AbortController().signal
    )
      .then((text) => {
        const raw = text?.match(EMOJI_RE)?.[0] ?? null;
        const emoji = raw ? coerceToBundled(raw) : null;
        if (emoji) cacheSet(title, emoji);
        return emoji;
      })
      .catch(() => null)
      .finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}

/** After a save that kept the offline guess: report Gemini's better emoji whenever it arrives. */
export async function refineSavedEmoji(title: string, saved: string, apply: (next: string) => void): Promise<void> {
  if (!saved || saved !== localEventEmoji(title)) return;
  const next = await pickEventEmojiWithGemini(title);
  if (next && next !== saved) apply(next);
}

/** Gemini's emoji if it answers within `maxMs`, otherwise the one on screen. */
export function settleEmoji(title: string, shown: string, maxMs: number): Promise<string> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(shown), maxMs);
    void pickEventEmojiWithGemini(title).then((next) => {
      clearTimeout(timer);
      resolve(next ?? shown);
    });
  });
}

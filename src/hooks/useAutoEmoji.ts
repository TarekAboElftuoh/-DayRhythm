import { useCallback, useEffect, useState } from 'react';
import { getCachedEventEmoji, pickEventEmojiWithGemini } from '../services/gemini/eventEmoji';
import { emojiCacheKey, pickShownEmoji, type EmojiAnswer } from '../utils/emojiRules';
import { coerceToBundled } from '../utils/fluentEmojiResolver';

const DEBOUNCE_MS = 300;
const EMOJI_LEAD_RE = /^\p{Extended_Pictographic}/u;

/**
 * The one auto-emoji behaviour for habits, tasks and events: the offline guess shows on the keystroke, Gemini
 * refines it after typing pauses. '' = nothing to add (inactive, empty, dismissed, or the title brings its own).
 */
export function useAutoEmoji(title: string, { active }: { active: boolean }): { emoji: string; dismiss: () => void } {
  const key = active ? emojiCacheKey(title) : '';
  const [remote, setRemote] = useState<EmojiAnswer | null>(null);
  const [dismissedKey, setDismissedKey] = useState('');
  const skip = !key || key === dismissedKey || EMOJI_LEAD_RE.test(key);

  // A cleared or closed form starts fresh.
  useEffect(() => {
    if (key) return;
    setRemote(null);
    setDismissedKey('');
  }, [key]);

  useEffect(() => {
    if (skip || getCachedEventEmoji(key)) return undefined;
    const timer = window.setTimeout(() => {
      void pickEventEmojiWithGemini(key).then((emoji) => {
        if (emoji) setRemote({ key, emoji });
      });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [key, skip]);

  const dismiss = useCallback(() => setDismissedKey(key), [key]);
  const rawEmoji = skip ? '' : pickShownEmoji({ key, remote, cached: getCachedEventEmoji(key) });
  const emoji = rawEmoji ? coerceToBundled(rawEmoji) : '';
  return { emoji, dismiss };
}

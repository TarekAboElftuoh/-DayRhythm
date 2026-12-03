import { useEffect, useRef, useState } from 'react';
import { emojiCacheKey, getCachedEventEmoji, localEventEmoji, pickEventEmojiWithGemini } from '../../../services/gemini/eventEmoji';

/** Non-blocking emoji for a new habit: instant local keyword guess, then Gemini refines after typing pauses. */
export function useHabitEmoji(title: string, open: boolean, isEditing: boolean): string {
  const [emoji, setEmoji] = useState('📌');
  const emojiKey = emojiCacheKey(title);
  const lastQueriedRef = useRef('');
  useEffect(() => {
    if (!open || isEditing || !emojiKey) {
      lastQueriedRef.current = '';
      return;
    }
    if (emojiKey === lastQueriedRef.current) return;
    lastQueriedRef.current = emojiKey;
    const cached = getCachedEventEmoji(emojiKey);
    if (cached) {
      setEmoji(cached);
      return;
    }
    const ac = new AbortController();
    const timer = window.setTimeout(() => {
      // Local guess only when Gemini is about to be asked; Gemini's pick is never overwritten per keystroke.
      setEmoji(localEventEmoji(emojiKey));
      pickEventEmojiWithGemini(emojiKey, ac.signal)
        .then((g) => {
          if (g && !ac.signal.aborted) setEmoji(g);
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      window.clearTimeout(timer);
      ac.abort();
      lastQueriedRef.current = '';
    };
  }, [emojiKey, open, isEditing]);
  return emoji;
}

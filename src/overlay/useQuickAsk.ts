import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { resolveVoiceSubmission } from '../components/gemini/useVoiceInput';
import { askTodayFromSnapshot, DEFAULT_TODAY_QUESTION } from './askToday';
import { bindQuickHost, readQuickSnapshot, triggerQuickHaptic } from './quickBridge';

export const MAX_QUICK_INPUT = 200;

export interface QuickMessage {
  tone: 'ok' | 'err';
  text: string;
  /** Offer the full app, where the Gemini key lives. */
  openGemini?: boolean;
}

/**
 * What dictated words do to the input. A draft that was already asked is spent, so new words replace
 * it instead of being glued to the old question. Like Enter, words are sent to Gemini only when the
 * overlay was opened to ask; from quick add they wait in the input.
 */
export function resolveQuickVoice(draft: string, lastAsked: string, transcript: string, askFirst: boolean): { input: string; ask: boolean } {
  const outcome = resolveVoiceSubmission(draft.trim() === lastAsked ? '' : draft, transcript);
  return { input: outcome.text.slice(0, MAX_QUICK_INPUT), ask: askFirst && outcome.mode === 'send' };
}

/** The overlay's draft, its Gemini turn, and the words and launch mode the Android host sends in. */
export function useQuickAsk(onAnswered: () => void) {
  const [input, setInput] = useState('');
  const [message, setMessage] = useState<QuickMessage | null>(null);
  const [answer, setAnswer] = useState('');
  const [asking, setAsking] = useState(false);
  /** Opened from the Gemini widget: Enter asks. Otherwise Enter adds a task. */
  const [askFirst, setAskFirst] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastAskedRef = useRef('');
  // The host can send the mode and the words in one go, before a render.
  const askFirstRef = useRef(false);

  const ask = useCallback(async (rawQuestion: string) => {
    const question = rawQuestion.trim() || DEFAULT_TODAY_QUESTION;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    lastAskedRef.current = rawQuestion.trim();
    triggerQuickHaptic('tick');
    setAsking(true);
    setMessage(null);
    // Read now, not at mount: a re-tapped widget can ask before the page repaints.
    const res = await askTodayFromSnapshot(question, readQuickSnapshot(), ctrl.signal);
    if (ctrl.signal.aborted) return;
    setAsking(false);
    setAnswer(res.ok ? res.answer : '');
    if (res.ok) onAnswered();
    else setMessage({ tone: 'err', text: res.answer, openGemini: res.needsKey });
  }, [onAnswered]);

  const latest = useRef({ input, ask });
  latest.current = { input, ask };

  // Layout effect: the host looks for the card and calls these hooks as soon as it is in the page.
  useLayoutEffect(() => bindQuickHost({
    onVoice: (text) => {
      const next = resolveQuickVoice(latest.current.input, lastAskedRef.current, text, askFirstRef.current);
      setInput(next.input);
      if (next.ask) void latest.current.ask(next.input);
    },
    onMode: (mode) => {
      askFirstRef.current = mode !== 'type';
      setAskFirst(askFirstRef.current);
      setAnswer('');
      setMessage(null);
      if (mode === 'today') void latest.current.ask('');
    },
  }), []);

  // Mount-only: a refreshed snapshot must not cancel a question that is already on its way.
  useEffect(() => () => abortRef.current?.abort(), []);

  return { input, setInput, message, setMessage, answer, setAnswer, asking, askFirst, ask };
}

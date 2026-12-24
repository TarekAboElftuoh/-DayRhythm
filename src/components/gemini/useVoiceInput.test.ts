import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hookState = vi.hoisted(() => ({
  values: [] as unknown[],
  index: 0,
  cleanups: [] as Array<() => void>,
  effectsRan: false,
}));

vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useState: (init: unknown) => {
    const i = hookState.index++;
    if (!(i in hookState.values)) hookState.values[i] = init;
    return [hookState.values[i], (next: unknown) => { hookState.values[i] = next; }];
  },
  useRef: (init: unknown) => {
    const i = hookState.index++;
    if (!(i in hookState.values)) hookState.values[i] = { current: init };
    return hookState.values[i];
  },
  useCallback: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  useEffect: (fn: () => void | (() => void)) => {
    if (hookState.effectsRan) return;
    const cleanup = fn();
    if (typeof cleanup === 'function') hookState.cleanups.push(cleanup);
  },
}));

import {
  VOICE_RESULT_EVENT,
  resolveVoiceSubmission,
  useVoiceInput,
  type SpeechRecognitionInstance,
} from './useVoiceInput';

function createFakeWindow(extra: Record<string, unknown> = {}) {
  const listeners = new Map<string, Set<(ev: Event) => void>>();
  return {
    ...extra,
    addEventListener: vi.fn((type: string, fn: (ev: Event) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: (ev: Event) => void) => {
      listeners.get(type)?.delete(fn);
    }),
    dispatchEvent: (ev: { type: string; detail?: unknown }) => {
      listeners.get(ev.type)?.forEach((fn) => fn(ev as unknown as Event));
      return true;
    },
    listenerCount: (type: string) => listeners.get(type)?.size ?? 0,
  };
}

function renderHook(onTranscript: (text: string) => void, lang = 'ar-EG') {
  hookState.index = 0;
  const result = useVoiceInput({ lang, onTranscript });
  hookState.effectsRan = true;
  return result;
}

function unmountHook() {
  const fns = hookState.cleanups.splice(0);
  fns.forEach((fn) => fn());
}

describe('useVoiceInput', () => {
  beforeEach(() => {
    hookState.values = [];
    hookState.index = 0;
    hookState.cleanups = [];
    hookState.effectsRan = false;
  });

  afterEach(() => {
    unmountHook();
    vi.unstubAllGlobals();
  });

  it('invokes Android bridge startVoiceInput("ar-EG") and delivers final transcript', () => {
    const startVoiceInput = vi.fn();
    const fakeWin = createFakeWindow({ DayRhythmNative: { startVoiceInput } });
    vi.stubGlobal('window', fakeWin);

    const onTranscript = vi.fn();
    const first = renderHook(onTranscript);
    expect(first.isSupported).toBe(true);
    expect(first.isListening).toBe(false);

    first.startListening();
    expect(startVoiceInput).toHaveBeenCalledExactlyOnceWith('ar-EG');
    expect(renderHook(onTranscript).isListening).toBe(true);

    fakeWin.dispatchEvent({ type: VOICE_RESULT_EVENT, detail: { text: 'رتب يومي بكرة' } });
    expect(onTranscript).toHaveBeenCalledExactlyOnceWith('رتب يومي بكرة');
    const after = renderHook(onTranscript);
    expect(after.isListening).toBe(false);
    expect(after.error).toBeNull();
  });

  it('falls back to Web SpeechRecognition, streams interimText, and handles denied/unsupported errors', () => {
    const instances: SpeechRecognitionInstance[] = [];
    class FakeSpeechRecognition implements SpeechRecognitionInstance {
      lang = '';
      interimResults = false;
      continuous = false;
      maxAlternatives = 0;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((ev: { error?: string }) => void) | null = null;
      onresult: SpeechRecognitionInstance['onresult'] = null;
      start = vi.fn(() => { this.onstart?.(); });
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        instances.push(this);
      }
    }

    const fakeWin = createFakeWindow({ webkitSpeechRecognition: FakeSpeechRecognition });
    vi.stubGlobal('window', fakeWin);

    const onTranscript = vi.fn();
    const hook = renderHook(onTranscript);
    expect(hook.isSupported).toBe(true);

    hook.startListening();
    const rec = instances[0]!;
    expect(rec.lang).toBe('ar-EG');
    expect(rec.interimResults).toBe(true);
    expect(rec.continuous).toBe(false);
    expect(renderHook(onTranscript).isListening).toBe(true);

    rec.onresult?.({ results: [{ length: 1, isFinal: false, 0: { transcript: 'ضيف مهمة' } }] });
    expect(renderHook(onTranscript).interimText).toBe('ضيف مهمة');

    rec.onresult?.({ results: [{ length: 1, isFinal: true, 0: { transcript: 'ضيف مهمة رياضة' } }] });
    rec.onend?.();
    expect(onTranscript).toHaveBeenCalledExactlyOnceWith('ضيف مهمة رياضة');
    expect(renderHook(onTranscript).isListening).toBe(false);

    // Denied permission error
    renderHook(onTranscript).startListening();
    instances[1]!.onerror?.({ error: 'not-allowed' });
    expect(renderHook(onTranscript).error).toContain('الميكروفون');

    // Unsupported environment
    unmountHook();
    hookState.values = [];
    hookState.effectsRan = false;
    vi.stubGlobal('window', createFakeWindow());
    const unsupported = renderHook(onTranscript);
    expect(unsupported.isSupported).toBe(false);
    unsupported.startListening();
    expect(renderHook(onTranscript).error).toContain('غير مدعوم');
  });

  it('auto-sends when draft was empty and appends when draft already had text', () => {
    expect(resolveVoiceSubmission('', 'لخص يومي')).toEqual({
      mode: 'send',
      text: 'لخص يومي',
    });
    expect(resolveVoiceSubmission('   ', '  لخص يومي  ')).toEqual({
      mode: 'send',
      text: 'لخص يومي',
    });
    expect(resolveVoiceSubmission('فكرني', 'أشرب مية')).toEqual({
      mode: 'append',
      text: 'فكرني أشرب مية',
    });
    expect(resolveVoiceSubmission('فكرني', '   ')).toEqual({
      mode: 'noop',
      text: 'فكرني',
    });
  });

  it('aborts active recognizer and removes native listener on unmount while listening', () => {
    const abort = vi.fn();
    class FakeSpeechRecognition implements SpeechRecognitionInstance {
      lang = '';
      interimResults = false;
      continuous = false;
      maxAlternatives = 0;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((ev: { error?: string }) => void) | null = null;
      onresult: SpeechRecognitionInstance['onresult'] = null;
      start = vi.fn(() => { this.onstart?.(); });
      stop = vi.fn();
      abort = abort;
    }

    const fakeWin = createFakeWindow({ SpeechRecognition: FakeSpeechRecognition });
    vi.stubGlobal('window', fakeWin);

    const onTranscript = vi.fn();
    renderHook(onTranscript).startListening();
    expect(fakeWin.listenerCount(VOICE_RESULT_EVENT)).toBe(1);

    unmountHook();
    expect(abort).toHaveBeenCalledOnce();
    expect(fakeWin.listenerCount(VOICE_RESULT_EVENT)).toBe(0);
  });
});

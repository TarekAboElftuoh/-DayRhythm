import { useCallback, useEffect, useRef, useState } from 'react';
import { getAndroidBridge } from '../../services/nativeBridgeTypes';

export const VOICE_RESULT_EVENT = 'dayrhythm:voice-result' as const;
const DEFAULT_VOICE_LANG = 'ar-EG';

interface NativeVoiceBridge {
  startVoiceInput: (lang: string) => void;
}

interface SpeechResultItem {
  readonly length: number;
  readonly isFinal?: boolean;
  [index: number]: { transcript: string } | undefined;
}

export interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onresult: ((ev: { results: ArrayLike<SpeechResultItem> }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;
type VoiceWindow = Window & {
  DayRhythmAndroid?: Partial<NativeVoiceBridge>;
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
};

export type VoiceSubmissionResult =
  | { mode: 'noop'; text: string }
  | { mode: 'send'; text: string }
  | { mode: 'append'; text: string };

/** Auto-send if draft was empty before dictation; otherwise append so user text is preserved. */
export function resolveVoiceSubmission(draftBeforeStart: string, transcript: string): VoiceSubmissionResult {
  const clean = transcript.trim();
  if (!clean) return { mode: 'noop', text: draftBeforeStart };
  const base = draftBeforeStart.trim();
  return base ? { mode: 'append', text: `${base} ${clean}` } : { mode: 'send', text: clean };
}

function getNativeVoiceBridge(): NativeVoiceBridge | null {
  if (typeof window === 'undefined') return null;
  const nativeBridge = getAndroidBridge() as Partial<NativeVoiceBridge> | undefined;
  if (typeof nativeBridge?.startVoiceInput === 'function') return nativeBridge as NativeVoiceBridge;
  const aliasBridge = (window as VoiceWindow).DayRhythmAndroid;
  return typeof aliasBridge?.startVoiceInput === 'function' ? (aliasBridge as NativeVoiceBridge) : null;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as VoiceWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function mapSpeechError(code?: string): string | null {
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return 'اسمح بصلاحية الميكروفون لاستخدام الإدخال الصوتي.';
  }
  if (code === 'audio-capture') return 'الميكروفون غير متاح حالياً.';
  if (code === 'network') return 'تعذّر الاتصال بخدمة التعرّف على الصوت.';
  if (code === 'no-speech' || code === 'aborted') return null;
  return 'تعذّر التقاط الصوت، جرّب مرة أخرى.';
}

function safeAbort(rec: SpeechRecognitionInstance | null): void {
  if (!rec) return;
  try {
    rec.abort();
  } catch {
    // Ignore recognizer teardown errors.
  }
}

export interface UseVoiceInputOptions {
  lang?: string;
  onTranscript: (transcript: string) => void;
}

export interface UseVoiceInputState {
  isSupported: boolean;
  isListening: boolean;
  interimText: string;
  error: string | null;
  clearError: () => void;
  startListening: () => void;
  stopListening: () => void;
}

export function useVoiceInput({ lang = DEFAULT_VOICE_LANG, onTranscript }: UseVoiceInputOptions): UseVoiceInputState {
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const androidActiveRef = useRef(false);
  const cancelledRef = useRef(false);
  const finalTextRef = useRef('');
  const latestTextRef = useRef('');

  const isSupported = Boolean(getNativeVoiceBridge() || getSpeechRecognitionCtor());
  const clearError = useCallback(() => setError(null), []);

  const stopListening = useCallback(() => {
    androidActiveRef.current = false;
    cancelledRef.current = true;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    safeAbort(rec);
    setIsListening(false);
    setInterimText('');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleNativeResult = (ev: Event) => {
      if (!androidActiveRef.current) return;
      androidActiveRef.current = false;
      setIsListening(false);
      setInterimText('');
      const detail = (ev as CustomEvent<{ text?: string; error?: string } | null>).detail;
      const text = typeof detail?.text === 'string' ? detail.text.trim() : '';
      const errMsg = typeof detail?.error === 'string' ? detail.error.trim() : '';
      if (text) {
        setError(null);
        onTranscriptRef.current(text);
      } else if (errMsg) {
        setError(errMsg);
      }
    };
    window.addEventListener(VOICE_RESULT_EVENT, handleNativeResult);
    return () => window.removeEventListener(VOICE_RESULT_EVENT, handleNativeResult);
  }, []);

  useEffect(() => () => {
    androidActiveRef.current = false;
    cancelledRef.current = true;
    safeAbort(recognitionRef.current);
    recognitionRef.current = null;
  }, []);

  const startListening = useCallback(() => {
    setError(null);
    setInterimText('');

    const nativeVoice = getNativeVoiceBridge();
    if (nativeVoice) {
      androidActiveRef.current = true;
      setIsListening(true);
      try {
        nativeVoice.startVoiceInput(lang);
      } catch {
        androidActiveRef.current = false;
        setIsListening(false);
        setError('تعذّر تشغيل الإدخال الصوتي.');
      }
      return;
    }

    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      setError('الإدخال الصوتي غير مدعوم على هذا الجهاز.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      cancelledRef.current = false;
      finalTextRef.current = '';
      latestTextRef.current = '';

      rec.onstart = () => {
        setIsListening(true);
        setError(null);
      };
      rec.onresult = (ev) => {
        if (cancelledRef.current) return;
        let finalPart = '';
        let interimPart = '';
        for (let i = 0; i < ev.results.length; i += 1) {
          const item = ev.results[i];
          const text = item?.[0]?.transcript ?? '';
          if (item?.isFinal) finalPart += text;
          else interimPart += text;
        }
        finalTextRef.current = finalPart.trim();
        const combined = [finalPart.trim(), interimPart.trim()].filter(Boolean).join(' ');
        latestTextRef.current = combined;
        setInterimText(combined);
      };
      rec.onerror = (ev) => {
        recognitionRef.current = null;
        setIsListening(false);
        setInterimText('');
        if (cancelledRef.current) return;
        const message = mapSpeechError(ev.error);
        if (message) setError(message);
      };
      rec.onend = () => {
        recognitionRef.current = null;
        setIsListening(false);
        setInterimText('');
        if (cancelledRef.current) return;
        const transcript = (finalTextRef.current || latestTextRef.current).trim();
        if (transcript) onTranscriptRef.current(transcript);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setError('تعذّر تشغيل الميكروفون.');
    }
  }, [lang]);

  return { isSupported, isListening, interimText, error, clearError, startListening, stopListening };
}

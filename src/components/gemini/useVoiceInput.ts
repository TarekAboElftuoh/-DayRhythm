import { useEffect, useRef, useState } from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import { getAndroidBridge } from '../../services/nativeBridgeTypes';
import { installSttGuard, localSttReady, startLocalStt, sttDropPending, warmStt } from '../../ai/local/sttClient';
import { getProviderMode } from '../../ai/providerMode';

export function useVoiceInput({
  language,
  input,
  setInput,
}: {
  language: AppLanguage;
  input: string;
  setInput: (val: string) => void;
}) {
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const voiceBaseInputRef = useRef('');
  const recognitionRef = useRef<{ stop: () => void; abort: () => void } | null>(null);

  useEffect(() => {
    // Runs before the controller's `voice-result` effect, which is declared after this hook.
    installSttGuard();
    void warmStt();
    return () => recognitionRef.current?.abort();
  }, []);

  const listeningNote = () => (language === 'ar' ? 'تكلّم الآن' : 'Listening');
  // Local mode must say so before a recognizer that may go online opens.
  const fallbackNote = (note: string) => {
    if (getProviderMode() !== 'local') return note;
    return `${note} · ${language === 'ar' ? 'التعرّف ده ممكن يستخدم الإنترنت' : 'This recognizer may use the internet'}`;
  };

  const startPackInput = () => {
    if (language !== 'ar' || !localSttReady()) return false;
    voiceBaseInputRef.current = input.trim();
    const session = startLocalStt('ar-EG', {
      onStopped: () => {
        setIsListeningVoice(false);
        setVoiceNote('بنكتب الكلام...');
      },
      onDone: (answered) => {
        setIsListeningVoice(false);
        if (!answered) setVoiceNote('');
        recognitionRef.current = null;
      },
    });
    if (!session) return false;
    recognitionRef.current = session;
    setIsListeningVoice(true);
    setVoiceNote(listeningNote());
    return true;
  };

  const toggleVoiceInput = () => {
    if (isListeningVoice) {
      recognitionRef.current?.stop();
      setIsListeningVoice(false);
      return;
    }
    // A second tap while the pack is still transcribing drops that text.
    recognitionRef.current?.abort();
    if (sttDropPending()) {
      setVoiceNote(language === 'ar' ? 'لحظة، بنقفل التسجيل اللي فات' : 'One moment, closing the last recording');
      setTimeout(() => setVoiceNote(''), 3000);
      return;
    }
    if (startPackInput()) return;

    const nativeVoice = getAndroidBridge();
    if (nativeVoice?.startVoiceInput) {
      voiceBaseInputRef.current = input.trim();
      setVoiceNote(fallbackNote(listeningNote()));
      nativeVoice.startVoiceInput(language === 'ar' ? 'ar-EG' : 'en-US');
      return;
    }

    type SpeechRecognitionCtor = new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      maxAlternatives: number;
      onstart: (() => void) | null;
      onend: (() => void) | null;
      onerror: ((ev: { error?: string }) => void) | null;
      onresult: ((ev: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      }) => void) | null;
      start: () => void;
      stop: () => void;
      abort: () => void;
    };

    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNote('الإملاء الصوتي غير مدعوم في هذا المتصفح');
      window.setTimeout(() => setVoiceNote(''), 4000);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = language === 'ar' ? 'ar-EG' : 'en-US';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      voiceBaseInputRef.current = input.trim();

      rec.onstart = () => {
        setIsListeningVoice(true);
        setVoiceNote(fallbackNote(language === 'ar' ? 'جارٍ الاستماع، تكلّم الآن' : 'Listening'));
      };

      rec.onresult = (ev) => {
        let transcript = '';
        for (let i = 0; i < ev.results.length; i++) {
          transcript += ev.results[i]?.[0]?.transcript ?? '';
        }
        const combined = [voiceBaseInputRef.current, transcript.trim()].filter(Boolean).join(' ');
        setInput(combined);
      };

      rec.onerror = (ev) => {
        setIsListeningVoice(false);
        if (ev.error === 'not-allowed') {
          setVoiceNote('يرجى السماح بصلاحية الميكروفون لاستخدام الإدخال الصوتي');
        } else if (ev.error !== 'no-speech') {
          setVoiceNote('تعذر التقاط الصوت، حاول مجدداً');
        } else {
          setVoiceNote('');
        }
        window.setTimeout(() => setVoiceNote(''), 3500);
      };

      rec.onend = () => {
        setIsListeningVoice(false);
        setVoiceNote('');
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListeningVoice(false);
      setVoiceNote('تعذر تشغيل الميكروفون');
      window.setTimeout(() => setVoiceNote(''), 3000);
    }
  };

  return {
    isListeningVoice,
    setIsListeningVoice,
    voiceNote,
    setVoiceNote,
    voiceBaseInputRef,
    recognitionRef,
    toggleVoiceInput,
  };
}

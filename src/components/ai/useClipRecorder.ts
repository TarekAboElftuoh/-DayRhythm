import { useCallback, useEffect, useRef, useState } from 'react';
import { encodeWav, mixToMono, peakLevel, saveClip, WAV_SAMPLE_RATE, type VoiceClip } from '../../ai/stt/wavEncoder';

export type RecorderPhase = 'idle' | 'starting' | 'recording' | 'saving';

const MAX_RECORD_MS = 15000;

function micError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'الميكروفون مقفول. افتحه من إعدادات الجهاز ← التطبيقات ← DayRhythm ← الأذونات ← الميكروفون، وجرّب تاني.';
  }
  if (name === 'NotFoundError') return 'مفيش ميكروفون متوصل.';
  if (name === 'NotReadableError') return 'الميكروفون مشغول أو مقفول. اقفل أي تطبيق بيستخدمه وراجع إذن الميكروفون.';
  return 'التسجيل ما اشتغلش. جرّب تاني.';
}

/** The browser decodes and resamples to 16 kHz; `encodeWav` then writes PCM16. */
async function toClip(id: string, blob: Blob): Promise<VoiceClip> {
  const context = new OfflineAudioContext(1, 1, WAV_SAMPLE_RATE);
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  const mono = mixToMono(audio);
  if (mono.length < audio.sampleRate / 4) throw new Error('too short');
  return { id, wav: encodeWav(mono, audio.sampleRate), seconds: mono.length / audio.sampleRate, peak: peakLevel(mono) };
}

/** One clip at a time. Closing the sheet drops an unfinished take and releases the microphone. */
export function useClipRecorder(open: boolean, onSaved: (clip: VoiceClip) => void) {
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [error, setError] = useState('');
  // Bumped on close: anything still in flight for an older take is ignored.
  const take = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const stop = useCallback(() => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onHidden = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      take.current += 1;
      stop();
      setPhase('idle');
      setError('');
    };
  }, [open, stop]);

  const start = useCallback(async (id: string) => {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('التسجيل مش مدعوم على الجهاز ده.');
      return;
    }
    const mine = ++take.current;
    setError('');
    setPhase('starting');
    let stream: MediaStream | undefined;
    const release = () => stream?.getTracks().forEach((track) => track.stop());
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      });
      if (mine !== take.current) return release();
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => { chunks.push(event.data); };
      const limit = window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, MAX_RECORD_MS);
      recorder.onstop = () => {
        window.clearTimeout(limit);
        release();
        if (mine !== take.current) return;
        setPhase('saving');
        void toClip(id, new Blob(chunks, { type: recorder.mimeType }))
          .then(async (clip) => {
            await saveClip(clip);
            onSaved(clip);
          })
          .catch(() => { if (mine === take.current) setError('التسجيل ما اتحفظش. سجّل تاني وقول الجملة كاملة.'); })
          .finally(() => { if (mine === take.current) setPhase('idle'); });
      };
      recorderRef.current = recorder;
      recorder.start();
      setPhase('recording');
    } catch (err) {
      release();
      if (mine !== take.current) return;
      setError(micError(err));
      setPhase('idle');
    }
  }, [onSaved]);

  const reset = useCallback(() => setError(''), []);
  return { phase, error, start, stop, reset };
}

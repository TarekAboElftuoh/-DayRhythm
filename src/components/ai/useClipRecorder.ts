import { useCallback, useEffect, useRef, useState } from 'react';
import { mixToMono, resampleLinear, WAV_SAMPLE_RATE } from '../../ai/stt/audioSamples';

export type RecorderPhase = 'idle' | 'starting' | 'recording' | 'saving';

const MAX_RECORD_MS = 15000;
const INTERRUPTED_NOTE = 'اتلغى التسجيل لما سبت التطبيق — تسجيلك المحفوظ زي ما هو، سجّل تاني لما ترجع.';

function micError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'الميكروفون مقفول. افتحه من إعدادات الجهاز ← التطبيقات ← DayRhythm ← الأذونات ← الميكروفون، وجرّب تاني.';
  }
  if (name === 'NotFoundError') return 'مفيش ميكروفون متوصل.';
  if (name === 'NotReadableError') return 'الميكروفون مشغول أو مقفول. اقفل أي تطبيق بيستخدمه وراجع إذن الميكروفون.';
  return 'التسجيل ما اشتغلش. جرّب تاني.';
}

/** 16 kHz mono samples. They stay in memory for this one take and are never stored. */
async function toSamples(blob: Blob): Promise<Float32Array> {
  const context = new OfflineAudioContext(1, 1, WAV_SAMPLE_RATE);
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  return resampleLinear(mixToMono(audio), audio.sampleRate);
}

/** Uses one finished take. Resolves to a message when the take is not good enough. */
export type TakeHandler = (samples: Float32Array) => Promise<string | undefined>;

/** One clip at a time. Closing the sheet drops an unfinished take and releases the microphone. */
export function useClipRecorder(open: boolean, onTake: TakeHandler) {
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [error, setError] = useState('');
  // Bumped on close or interruption: anything still in flight for an older take is ignored.
  const take = useRef(0);
  const phaseRef = useRef<RecorderPhase>('idle');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const limitRef = useRef<number | undefined>(undefined);

  const updatePhase = useCallback((next: RecorderPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const releaseActive = useCallback(() => {
    if (limitRef.current !== undefined) {
      window.clearTimeout(limitRef.current);
      limitRef.current = undefined;
    }
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state === 'recording') recorder.stop();
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());
  }, []);

  const stop = useCallback(() => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }, []);

  const abort = useCallback((note = '') => {
    if (phaseRef.current === 'idle' && !recorderRef.current && !streamRef.current) return;
    take.current += 1;
    releaseActive();
    updatePhase('idle');
    setError(note);
  }, [releaseActive, updatePhase]);

  useEffect(() => {
    if (!open) return;
    const onHidden = () => { if (document.visibilityState === 'hidden') abort(INTERRUPTED_NOTE); };
    const onPageHide = () => abort(INTERRUPTED_NOTE);
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onPageHide);
      take.current += 1;
      releaseActive();
      phaseRef.current = 'idle';
      setPhase('idle');
      setError('');
    };
  }, [open, abort, releaseActive]);

  const start = useCallback(async () => {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('التسجيل مش مدعوم على الجهاز ده.');
      return;
    }
    const mine = ++take.current;
    setError('');
    updatePhase('starting');
    let stream: MediaStream | undefined;
    const release = () => {
      if (streamRef.current === stream) streamRef.current = null;
      stream?.getTracks().forEach((track) => track.stop());
    };
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      });
      if (mine !== take.current) return release();
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => { chunks.push(event.data); };
      const limit = window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, MAX_RECORD_MS);
      limitRef.current = limit;
      recorder.onstop = () => {
        window.clearTimeout(limit);
        if (limitRef.current === limit) limitRef.current = undefined;
        if (recorderRef.current === recorder) recorderRef.current = null;
        release();
        if (mine !== take.current) return;
        updatePhase('saving');
        void toSamples(new Blob(chunks, { type: recorder.mimeType }))
          .then(async (samples) => {
            if (mine !== take.current) return;
            const problem = await onTake(samples);
            if (problem && mine === take.current) setError(problem);
          })
          .catch(() => { if (mine === take.current) setError('التسجيل ما اشتغلش. سجّل تاني وقول الجملة كاملة.'); })
          .finally(() => { if (mine === take.current) updatePhase('idle'); });
      };
      recorderRef.current = recorder;
      recorder.start();
      updatePhase('recording');
    } catch (err) {
      release();
      if (mine !== take.current) return;
      setError(micError(err));
      updatePhase('idle');
    }
  }, [onTake, updatePhase]);

  const reset = useCallback(() => setError(''), []);
  return { phase, error, start, stop, reset };
}

import { useCallback, useEffect, useState } from 'react';
import { VOICE_CALIBRATION_PHRASES as PHRASES } from '../../ai/stt/voiceCalibrationPhrases';
import { buildVoiceprint, extractVoiceVector, verifyVoiceprint, type VoiceprintMatch, type VoiceprintProfile } from '../../ai/stt/voiceprint';
import { clearVoiceprint, loadVoiceprint, saveVoiceprint } from '../../ai/stt/voiceprintStore';
import { useClipRecorder } from './useClipRecorder';

const TOO_SHORT = 'الصوت قصير أو واطي. قرّب من الميكروفون وقول الجملة كاملة.';
const NOT_SAVED = 'البصمة ما اتحفظتش على الجهاز. سجّل الجملة دي تاني.';

/** Enrolls the six phrases in order, then checks live takes against the saved voiceprint. */
export function useVoiceprint(open: boolean) {
  const [loaded, setLoaded] = useState(false);
  const [profile, setProfile] = useState<VoiceprintProfile>();
  const [vectors, setVectors] = useState<number[][]>([]);
  const [match, setMatch] = useState<VoiceprintMatch>();
  const [storageError, setStorageError] = useState('');

  useEffect(() => {
    loadVoiceprint()
      .then(setProfile)
      .catch(() => setStorageError('مش قادرين نفتح تخزين الجهاز.'))
      .finally(() => setLoaded(true));
  }, []);

  const onTake = useCallback(async (samples: Float32Array): Promise<string | undefined> => {
    const vector = extractVoiceVector(samples);
    if (!vector) return TOO_SHORT;
    if (profile) {
      setMatch(verifyVoiceprint(samples, profile));
      return undefined;
    }
    const next = [...vectors, vector];
    if (next.length < PHRASES.length) {
      setVectors(next);
      return undefined;
    }
    const built = buildVoiceprint(next);
    if (!built) return TOO_SHORT;
    try {
      await saveVoiceprint(built);
    } catch {
      return NOT_SAVED;
    }
    setProfile(built);
    setVectors([]);
    return undefined;
  }, [profile, vectors]);

  const recorder = useClipRecorder(open, onTake);
  const { reset } = recorder;

  const undo = () => { reset(); setVectors((prev) => prev.slice(0, -1)); };
  const clear = () => clearVoiceprint()
    .then(() => { reset(); setProfile(undefined); setVectors([]); setMatch(undefined); setStorageError(''); })
    .catch(() => setStorageError('المسح ما تمش. جرّب تاني.'));
  const record = () => {
    if (recorder.phase === 'recording') return recorder.stop();
    setMatch(undefined);
    void recorder.start();
  };

  return { ...recorder, error: recorder.error || storageError, loaded, profile, step: vectors.length, match, record, undo, clear };
}

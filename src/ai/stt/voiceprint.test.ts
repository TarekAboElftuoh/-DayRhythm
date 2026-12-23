import { describe, expect, it } from 'vitest';
import { WAV_SAMPLE_RATE } from './audioSamples';
import { buildVoiceprint, extractVoiceVector, verifyVoiceprint } from './voiceprint';

interface Tone { hz: number; formants: readonly number[] }
const LOW: Tone = { hz: 115, formants: [600, 1100, 2400] };
const HIGH: Tone = { hz: 235, formants: [850, 1900, 3300] };

/** A buzzy vowel: harmonics of a slowly moving pitch, shaped by formants, with silence at both ends. */
function speak({ hz, formants }: Tone, phrase: number, gain = 0.3): Float32Array {
  const pcm = new Float32Array(WAV_SAMPLE_RATE * 1.4);
  const from = WAV_SAMPLE_RATE * 0.2;
  let turn = 0;
  let seed = phrase + 1;
  for (let i = 0; i < pcm.length; i++) {
    seed = (seed * 16807) % 2147483647;
    pcm[i] = (seed / 2147483647 - 0.5) * 0.001;
    if (i < from || i > pcm.length - from) continue;
    const t = i / WAV_SAMPLE_RATE;
    const pitch = hz * (1 + 0.06 * Math.sin(2 * Math.PI * (1 + phrase * 0.2) * t));
    turn += (2 * Math.PI * pitch) / WAV_SAMPLE_RATE;
    let sum = 0;
    for (let h = 1; h * pitch < 5000; h++) {
      const shape = formants.reduce((total, f) => {
        const center = f * (1 + 0.08 * Math.sin(2 * Math.PI * 3 * t + phrase));
        return total + Math.exp(-(((h * pitch - center) / 180) ** 2));
      }, 0.02);
      sum += Math.sin(h * turn) * shape;
    }
    pcm[i] += sum * gain * 0.3;
  }
  return pcm;
}

const enroll = (tone: Tone) => {
  const vectors = [0, 1, 2, 3, 4, 5].flatMap((phrase) => extractVoiceVector(speak(tone, phrase)) ?? []);
  const size = vectors.length / 6;
  const profile = buildVoiceprint([0, 1, 2, 3, 4, 5].map((i) => vectors.slice(i * size, (i + 1) * size)));
  if (!profile) throw new Error('no profile');
  return profile;
};

describe('voiceprint', () => {
  const low = enroll(LOW);
  const high = enroll(HIGH);

  it('matches the same tone on a phrase it never heard', () => {
    expect(verifyVoiceprint(speak(LOW, 9), low).matched).toBe(true);
    expect(verifyVoiceprint(speak(HIGH, 9), high).matched).toBe(true);
  });

  it('rejects a clearly different pitch and timbre, both ways', () => {
    expect(verifyVoiceprint(speak(HIGH, 9), low).matched).toBe(false);
    expect(verifyVoiceprint(speak(LOW, 9), high).matched).toBe(false);
  });

  it('ignores how loud the voice is', () => {
    expect(verifyVoiceprint(speak(LOW, 9, 0.08), low).matched).toBe(true);
  });

  it('rejects silence and takes that are too short', () => {
    expect(verifyVoiceprint(new Float32Array(WAV_SAMPLE_RATE), low)).toEqual({ matched: false, score: 0 });
    expect(extractVoiceVector(speak(LOW, 1).slice(0, 5000))).toBeUndefined();
  });

  it('keeps one small serializable profile and needs at least three phrases', () => {
    expect(low.samples).toBe(6);
    expect(low.threshold).toBeGreaterThanOrEqual(0.8);
    expect(JSON.stringify(low).length).toBeLessThan(1_000);
    expect(buildVoiceprint([low.vector, low.vector])).toBeUndefined();
  });
});

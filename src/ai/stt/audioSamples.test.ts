import { describe, expect, it } from 'vitest';
import { mixToMono, peakLevel, resampleLinear } from './audioSamples';
import { VOICE_CALIBRATION_PHRASES } from './voiceCalibrationPhrases';
import bench from '../../../scripts/stt-bench/prompts_eg.json';

describe('audio samples', () => {
  it('resamples to the expected length and interpolates linearly', () => {
    expect(resampleLinear(new Float32Array(44100), 44100)).toHaveLength(16000);
    expect(resampleLinear(new Float32Array(48000), 48000)).toHaveLength(16000);
    expect(resampleLinear(new Float32Array(8000), 8000)).toHaveLength(16000);
    expect(Array.from(resampleLinear(new Float32Array([0, 1]), 8000))).toEqual([0, 0.5, 1, 1]);
  });

  it('mixes channels to mono and measures the peak', () => {
    const channels = [new Float32Array([1, -0.5]), new Float32Array([0, -0.5])];
    const mono = mixToMono({ numberOfChannels: 2, length: 2, getChannelData: (c) => channels[c] });
    expect(Array.from(mono)).toEqual([0.5, -0.5]);
    expect(peakLevel(mono)).toBe(0.5);
  });

  it('uses six phrases that the STT bench can score', () => {
    expect(VOICE_CALIBRATION_PHRASES).toHaveLength(6);
    for (const phrase of VOICE_CALIBRATION_PHRASES) {
      expect(bench.prompts.find((p) => p.id === phrase.id)?.text).toBe(phrase.text);
    }
  });
});

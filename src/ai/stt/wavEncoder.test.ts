import { describe, expect, it } from 'vitest';
import { encodeWav, mixToMono, peakLevel, resampleLinear } from './wavEncoder';
import { VOICE_CALIBRATION_PHRASES } from './voiceCalibrationPhrases';
import bench from '../../../scripts/stt-bench/prompts_eg.json';

const ascii = (view: DataView, at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));

describe('wavEncoder', () => {
  it('writes a RIFF/WAVE header for 16 kHz mono PCM16', () => {
    const view = new DataView(encodeWav(new Float32Array(48000), 48000));
    expect([ascii(view, 0), ascii(view, 8), ascii(view, 12), ascii(view, 36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint32(28, true)).toBe(32000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(32000);
    expect(view.getUint32(4, true)).toBe(view.byteLength - 8);
  });

  it('resamples to the expected length and interpolates linearly', () => {
    expect(resampleLinear(new Float32Array(44100), 44100)).toHaveLength(16000);
    expect(resampleLinear(new Float32Array(48000), 48000)).toHaveLength(16000);
    expect(resampleLinear(new Float32Array(8000), 8000)).toHaveLength(16000);
    expect(Array.from(resampleLinear(new Float32Array([0, 1]), 8000))).toEqual([0, 0.5, 1, 1]);
  });

  it('clamps samples to the PCM16 range', () => {
    const view = new DataView(encodeWav(new Float32Array([2, -2]), 16000));
    expect([view.getInt16(44, true), view.getInt16(46, true)]).toEqual([32767, -32768]);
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

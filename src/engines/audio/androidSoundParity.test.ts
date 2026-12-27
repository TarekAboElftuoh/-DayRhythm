import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOUND_FAMILIES } from './soundRegistry';

const RAW_DIR = resolve(__dirname, '../../../native/android-webkit/app/src/main/res/raw');
const wavFamilies = SOUND_FAMILIES.filter((family) => !existsSync(resolve(RAW_DIR, `dr_${family}.ogg`)));

describe('Android res/raw sound parity', () => {
  it.each(wavFamilies)('dr_%s.wav is 48 kHz mono 16-bit PCM, peak <= -1 dBFS, no clipping', (family) => {
    const path = resolve(RAW_DIR, `dr_${family}.wav`);
    expect(existsSync(path)).toBe(true);
    const buf = readFileSync(path);
    expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
    expect(buf.toString('ascii', 8, 12)).toBe('WAVE');
    expect(buf.toString('ascii', 12, 16)).toBe('fmt ');
    expect(buf.readUInt16LE(20)).toBe(1); // PCM
    const channels = buf.readUInt16LE(22);
    expect(channels).toBe(1);
    expect(buf.readUInt32LE(24)).toBe(48000);
    expect(buf.readUInt16LE(34)).toBe(16);
    expect(buf.toString('ascii', 36, 40)).toBe('data');
    const dataLen = buf.readUInt32LE(40);
    expect(dataLen).toBeGreaterThan(0);
    let peak = 0;
    let clipped = 0;
    for (let o = 44; o + 2 <= 44 + dataLen; o += 2) {
      const s = Math.abs(buf.readInt16LE(o));
      if (s > peak) peak = s;
      if (s >= 32767) clipped++;
    }
    const dbfs = 20 * Math.log10(peak / 32768);
    expect(dbfs).toBeLessThanOrEqual(-0.9);
    expect(clipped).toBe(0);
  });

  it('legacy WAVs are gone', () => {
    for (const f of ['focus_work', 'meeting_event', 'sleep_suhoor', 'task', 'walk_health']) {
      expect(existsSync(resolve(RAW_DIR, `dr_${f}.wav`))).toBe(false);
    }
  });
});

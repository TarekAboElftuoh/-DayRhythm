import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOUND_FAMILIES } from './soundRegistry';

const ROOT = resolve(__dirname, '../../..');
const WEB_DIR = resolve(ROOT, 'public/sounds');
const RAW_DIR = resolve(ROOT, 'native/android-webkit/app/src/main/res/raw');
const LICENSES = readFileSync(resolve(ROOT, 'assets/sounds/LICENSES.md'), 'utf8');
const EPS = 0.001; // clips are built with exact 0.6 s pad / 2.4 s trim bounds

function wavSeconds(buf: Buffer): number {
  expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
  expect(buf.toString('ascii', 8, 12)).toBe('WAVE');
  let p = 12;
  let rate = 0;
  let bytesPerSec = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      expect(buf.readUInt16LE(p + 8)).toBe(1); // PCM
      rate = buf.readUInt32LE(p + 12);
      bytesPerSec = buf.readUInt32LE(p + 16);
    } else if (id === 'data') {
      expect(rate).toBeGreaterThan(0);
      return size / bytesPerSec;
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}

describe('sound manifest', () => {
  it('covers 19 families', () => {
    expect(SOUND_FAMILIES).toHaveLength(19);
  });

  it.each([...SOUND_FAMILIES])('dr_%s.wav: fallback parity, 0.6-2.4 s, attributed', (family) => {
    const web = resolve(WEB_DIR, `dr_${family}.wav`);
    const android = resolve(RAW_DIR, `dr_${family}.wav`);
    expect(existsSync(web)).toBe(true);
    const a = readFileSync(web);
    if (!existsSync(resolve(RAW_DIR, `dr_${family}.ogg`))) {
      expect(a.equals(readFileSync(android))).toBe(true);
    }
    const sec = wavSeconds(a);
    expect(sec).toBeGreaterThanOrEqual(0.6 - EPS);
    expect(sec).toBeLessThanOrEqual(2.4 + EPS);
    expect(LICENSES).toMatch(new RegExp(`^\\| ${family} \\| .+\\| (CC0|CC-BY|Apache-2\\.0|GPL-2\\.0)[^|]*\\|\\r?$`, 'm'));
  });
});

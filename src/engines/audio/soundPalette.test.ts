import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND_REPEATS } from './state';
import { SOUND_FAMILIES, SOUND_PALETTE, resolveSoundFamily } from './soundRegistry';

const ROOT = resolve(__dirname, '../../..');
const DIRS = ['public/sounds', 'native/android-webkit/app/src/main/res/raw'].map((d) => resolve(ROOT, d));
const sha = (dir: string, family: string) =>
  createHash('sha256').update(readFileSync(resolve(dir, `dr_${family}.wav`))).digest('hex');

describe('sound palette', () => {
  it('ships exactly one dr_ file per family, no orphans', () => {
    const expected = SOUND_FAMILIES.map((f) => `dr_${f}.wav`).sort();
    for (const dir of DIRS) {
      expect(readdirSync(dir).filter((f) => f.startsWith('dr_')).sort()).toEqual(expected);
    }
  });

  it('every family is a byte copy of its palette clip, nine distinct clips', () => {
    expect(new Set(Object.values(SOUND_PALETTE)).size).toBe(9);
    for (const dir of DIRS) {
      for (const f of SOUND_FAMILIES) expect(sha(dir, f), f).toBe(sha(dir, SOUND_PALETTE[f]));
      expect(new Set(SOUND_FAMILIES.map((f) => sha(dir, f))).size).toBe(9);
    }
  });

  it('keeps the approved water and focus clips untouched', () => {
    for (const dir of DIRS) {
      expect(sha(dir, 'water')).toBe('f4f39e0a061ee6735fbdede089f875c2d0f0e4e42d25b6f42878ed129162b1cb');
      expect(sha(dir, 'focus')).toBe('bac5c4fb2ea983e7bc9d880fd660165708e14f24b003cb49e657732ccc337c04');
    }
  });

  it('resolves every alert category to a mapped family', () => {
    for (const kind of Object.keys(DEFAULT_SOUND_REPEATS)) {
      expect(SOUND_PALETTE[resolveSoundFamily({ kind })], kind).toBeDefined();
    }
  });
});

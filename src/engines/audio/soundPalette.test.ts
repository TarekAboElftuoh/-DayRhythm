import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND_REPEATS } from './state';
import { SOUND_FAMILIES, SOUND_PALETTE, resolveSoundFamily } from './soundRegistry';

const ROOT = resolve(__dirname, '../../..');
const DIRS = ['public/sounds', 'native/android-webkit/app/src/main/res/raw'].map((d) => resolve(ROOT, d));
const ASSETS = [...new Set(Object.values(SOUND_PALETTE))];
const oggFiles = ASSETS.map((asset) => `dr_${asset}.ogg`).sort();
const sha = (dir: string, family: string) =>
  createHash('sha256').update(readFileSync(resolve(dir, `dr_${family}.wav`))).digest('hex');

describe('sound palette', () => {
  it('exports only canonical OGG clips, with identical bytes on both platforms', () => {
    const [web, android] = DIRS;
    const exported = DIRS.map((dir) => readdirSync(dir).filter((f) => /^dr_.*\.ogg$/.test(f)).sort());
    if (exported.every((files) => files.length === 0)) return; // Source checkout ships the legacy WAV pack.
    expect(exported).toEqual([oggFiles, oggFiles]);
    for (const file of oggFiles) {
      const clip = readFileSync(resolve(web, file));
      expect(clip.equals(readFileSync(resolve(android, file))), file).toBe(true);
      expect(existsSync(resolve(android, file.replace(/\.ogg$/, '.wav'))), file).toBe(false);
      const id = clip.indexOf('\x01vorbis');
      expect(id).toBeGreaterThan(0);
      expect(clip[id + 11]).toBe(1);
      expect(clip.readUInt32LE(id + 12)).toBe(48_000);
    }
  });

  it('maps every family to one of nine distinct clips with a web WAV fallback', () => {
    const [web] = DIRS;
    expect(ASSETS.sort()).toEqual([
      'focus', 'habit_done', 'medication', 'prayer', 'sleep', 'sunlight', 'urgent', 'wake', 'water',
    ]);
    for (const family of SOUND_FAMILIES) {
      const asset = SOUND_PALETTE[family];
      expect(sha(web, family), family).toBe(sha(web, asset === 'sunlight' ? 'general' : asset));
    }
    expect(new Set(SOUND_FAMILIES.map((family) => sha(web, family))).size).toBe(9);
  });

  it('keeps the approved water and focus WAV fallbacks intact', () => {
    const [web] = DIRS;
    expect(sha(web, 'water')).toBe('f4f39e0a061ee6735fbdede089f875c2d0f0e4e42d25b6f42878ed129162b1cb');
    expect(sha(web, 'focus')).toBe('bac5c4fb2ea983e7bc9d880fd660165708e14f24b003cb49e657732ccc337c04');
  });

  it('resolves every alert category to a mapped family', () => {
    for (const kind of Object.keys(DEFAULT_SOUND_REPEATS)) {
      expect(SOUND_PALETTE[resolveSoundFamily({ kind })], kind).toBeDefined();
    }
  });
});

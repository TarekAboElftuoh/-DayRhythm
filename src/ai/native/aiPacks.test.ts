import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const MANIFEST_PATH = path.resolve(import.meta.dirname, '../../../core/ai-packs.json');
const SHA256_RE = /^[0-9a-f]{64}$/;
const GITHUB_LIMIT_BYTES = 2 * 1024 * 1024 * 1024;
const OWN_RELEASE_RE = /^https:\/\/github\.com\/TarekAboElftuoh\/-DayRhythm\/releases\/download\/ai-models-[^/]+\/[^/]+$/;
const HF_PINNED_RE = /^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{7,40}\/.+$/;
const VALID_SLOTS = new Set(['router', 'llm', 'voiceprint', 'stt', 'runtime']);
const VALID_PLATFORMS = new Set(['android', 'windows']);

interface PackFile {
  name: string;
  url: string;
  bytes: number;
  sha256: string;
  unzip?: boolean;
}

interface PackEntry {
  packId: string;
  slot: string;
  version: string;
  license: string;
  requires?: string[];
  minRamMb?: number;
  platforms?: Array<'android' | 'windows'>;
  candidate?: boolean;
  comingSoon?: boolean;
  llm?: { profile: string; ctx: number; model: string; mmproj?: string };
  files: PackFile[];
}

interface PackManifest {
  version: number;
  packs: PackEntry[];
}

function loadManifest(): PackManifest {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as PackManifest;
}

function appliesToPlatform(pack: PackEntry, platform: 'android' | 'windows'): boolean {
  return !pack.platforms || pack.platforms.length === 0 || pack.platforms.includes(platform);
}

function requiredForPlatform(manifest: PackManifest, pack: PackEntry, platform: 'android' | 'windows'): string[] {
  const byId = new Map(manifest.packs.map((p) => [p.packId, p]));
  return (pack.requires ?? []).filter((reqId) => {
    const req = byId.get(reqId);
    return req ? appliesToPlatform(req, platform) : true;
  });
}

describe('core/ai-packs.json manifest contract', () => {
  const manifest = loadManifest();

  it('has valid top-level schema and unique packIds', () => {
    expect(manifest.version).toBe(1);
    expect(Array.isArray(manifest.packs)).toBe(true);
    const ids = manifest.packs.map((p) => p.packId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const pack of manifest.packs) {
      expect(pack.packId).toBeTruthy();
      expect(VALID_SLOTS.has(pack.slot)).toBe(true);
      expect(pack.version).toBeTruthy();
      expect(pack.license).toBeTruthy();
      expect(Array.isArray(pack.files)).toBe(true);
      if (pack.platforms) {
        for (const plat of pack.platforms) expect(VALID_PLATFORMS.has(plat)).toBe(true);
      }
    }
  });

  it('enforces https, allowed hosts, 64-hex SHA-256, and <2 GiB GitHub limit on downloadable packs', () => {
    const downloadable = manifest.packs.filter((p) => !p.comingSoon);
    expect(downloadable.map((pack) => pack.packId).sort()).toEqual(['llm-qwen35-4b', 'rt-llama-win']);
    for (const pack of downloadable) {
      expect(pack.files.length).toBeGreaterThan(0);
      for (const file of pack.files) {
        expect(file.name).toBeTruthy();
        expect(file.name.includes('..') || file.name.includes('/') || file.name.includes('\\')).toBe(false);
        expect(file.url.startsWith('https://')).toBe(true);
        const allowed = OWN_RELEASE_RE.test(file.url) || HF_PINNED_RE.test(file.url);
        expect(allowed, `Disallowed URL host/path: ${file.url}`).toBe(true);
        expect(file.sha256).toMatch(SHA256_RE);
        expect(file.bytes).toBeGreaterThan(0);
        if (file.url.startsWith('https://github.com/')) {
          expect(file.bytes).toBeLessThan(GITHUB_LIMIT_BYTES);
        }
      }
    }
  });

  it('keeps packs with missing hashes marked comingSoon', () => {
    for (const pack of manifest.packs) {
      const hasMissingHash = pack.files.length === 0 || pack.files.some((f) => !SHA256_RE.test(f.sha256) || !f.url);
      if (hasMissingHash) {
        expect(pack.comingSoon).toBe(true);
      }
    }
    const voiceOwner = manifest.packs.find((p) => p.packId === 'voice-owner');
    const sttEgyptian = manifest.packs.find((p) => p.packId === 'stt-egyptian');
    expect(voiceOwner?.comingSoon).toBe(true);
    expect(sttEgyptian?.comingSoon).toBe(true);
  });

  it('resolves every requires reference and treats Windows-only requirements as satisfied on Android', () => {
    const ids = new Set(manifest.packs.map((p) => p.packId));
    for (const pack of manifest.packs) {
      for (const req of pack.requires ?? []) {
        expect(ids.has(req)).toBe(true);
      }
    }
    const qwen = manifest.packs.find((p) => p.packId === 'llm-qwen35-4b')!;
    expect(requiredForPlatform(manifest, qwen, 'windows')).toEqual(['rt-llama-win']);
    expect(requiredForPlatform(manifest, qwen, 'android')).toEqual([]);
  });

  it('declares llm metadata on llm packs without hard-coding in engines', () => {
    const qwen = manifest.packs.find((p) => p.packId === 'llm-qwen35-4b')!;
    expect(qwen.minRamMb).toBeGreaterThanOrEqual(6144);
    expect(qwen.license).toBe('Apache-2.0');
    expect(qwen.files).toMatchObject([{ name: 'Qwen3.5-4B-Q4_K_M.gguf', bytes: 2_740_937_888 }]);
    expect(qwen.llm).toEqual({
      profile: 'qwen35',
      ctx: 4096,
      model: 'Qwen3.5-4B-Q4_K_M.gguf',
    });
  });
});

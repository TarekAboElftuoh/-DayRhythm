/**
 * Sound normalization pipeline.
 * assets/sounds/src/<palette>/<clip>  ->  mono / 48 kHz / 16-bit WAV
 *   public/sounds/dr_<family>.wav  +  native/android-webkit/app/src/main/res/raw/dr_<family>.wav (byte-identical)
 *
 * Nine-clip palette (SOUND_PALETTE): trim silence -> pad 0.6 s / cap 2.4 s -> two-pass loudnorm
 * (-16 LUFS, -1 dBTP) -> 48 kHz -> 5 ms fades. dr_water / dr_focus are approved and never rebuilt.
 * assets/sounds/LICENSES.md is regenerated from per-clip sources.json.
 * Run: npm run build:sounds   (system ffmpeg or ffmpeg-static)
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUND_FAMILIES, SOUND_PALETTE, type SoundFamily } from '../src/engines/audio/soundRegistry';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = join(ROOT, 'assets', 'sounds', 'src');
const OUT_WEB = join(ROOT, 'public', 'sounds');
const OUT_ANDROID = join(ROOT, 'native', 'android-webkit', 'app', 'src', 'main', 'res', 'raw');
/** Approved as shipped: never re-encoded. */
const FROZEN = new Set<SoundFamily>(['water', 'focus']);

interface SrcInfo { file: string; title: string; page: string; author: string; license: string }

const readManifest = (family: SoundFamily): SrcInfo[] => {
  const path = join(SRC_DIR, family, 'sources.json');
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as SrcInfo[]) : [];
};

function writeLicenses(): void {
  const rows = SOUND_FAMILIES.flatMap((f) =>
    readManifest(SOUND_PALETTE[f]).map((m) => `| ${f} | ${m.title} | ${m.author} | ${m.page} | ${m.license} |`));
  const md = [
    '# Sound asset licences', '',
    'Nine-clip palette, normalized by `npm run build:sounds`. Licences differ per clip; most require attribution',
    '(this file). Entries marked "unverified" or "package level" still need checking against upstream.', '',
    '| Family | Title | Author | Source | License |', '|---|---|---|---|---|', ...rows, '',
  ].join('\n');
  writeFileSync(join(ROOT, 'assets', 'sounds', 'LICENSES.md'), md);
}

const SAMPLE_RATE = 48000;
const BYTES_PER_SEC = SAMPLE_RATE * 2; // mono, 16-bit
const MIN_S = 0.6;
const MAX_S = 2.4;
const FADE_S = 0.005;
const TARGET_LUFS = -16;
const TRUE_PEAK = -1;
function resolveFfmpeg(): string {
  try {
    const p = createRequire(import.meta.url)('ffmpeg-static') as string | null;
    if (p && existsSync(p)) return p;
  } catch { /* fall through to system ffmpeg */ }
  return 'ffmpeg';
}
const FFMPEG = resolveFfmpeg();

function ff(args: string[]): string {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', '-y', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${args.join(' ')}\n${r.stderr}`);
  return r.stderr;
}

const SIL = 'start_periods=1:start_threshold=-50dB:start_silence=0.02:detection=peak';
const TRIM_BOTH = `silenceremove=${SIL},areverse,silenceremove=${SIL},areverse`;

function listSources(family: string): string[] {
  const dir = join(SRC_DIR, family);
  if (!existsSync(dir)) throw new Error(`missing source dir: ${dir}`);
  const files = readdirSync(dir).filter((f) => /\.(wav|ogg|oga|opus|mp3|flac)$/i.test(f)).sort();
  if (!files.length) throw new Error(`no source clips in ${dir}`);
  return files.map((f) => join(dir, f));
}

function readWavSeconds(file: string): number {
  const b = readFileSync(file);
  let p = 12;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4);
    const size = b.readUInt32LE(p + 4);
    if (id === 'data') return size / BYTES_PER_SEC;
    p += 8 + size + (size & 1);
  }
  throw new Error(`no data chunk: ${file}`);
}

function buildFamily(family: SoundFamily, tmp: string): string {
  const srcs = listSources(family);
  const inputs = srcs.flatMap((s) => ['-i', s]);
  const n = srcs.length;
  const chains = srcs.map((_, i) => `[${i}:a]aresample=${SAMPLE_RATE},pan=mono|c0=0.5*c0+0.5*c1,${TRIM_BOTH}[a${i}]`);
  const mixIn = srcs.map((_, i) => `[a${i}]`).join('');
  const head = n > 1
    ? `${chains.join(';')};${mixIn}amix=inputs=${n}:normalize=0:duration=longest,apad=whole_dur=${MIN_S},atrim=0:${MAX_S}`
    : `${chains[0].replace('[a0]', '')},apad=whole_dur=${MIN_S},atrim=0:${MAX_S}`;
  const graph = (tail: string) => `${head},${tail}`;
  const loud = `loudnorm=I=${TARGET_LUFS}:TP=${TRUE_PEAK}:LRA=11`;

  // pass 1: measure
  const log = ff([...inputs, '-filter_complex', `${graph(`${loud}:print_format=json`)}[o]`, '-map', '[o]', '-f', 'null', '-']);
  const m = /\{[^{}]*"input_i"[^{}]*\}/s.exec(log);
  if (!m) throw new Error(`${family}: loudnorm measure parse failed`);
  const j = JSON.parse(m[0]) as Record<string, string>;
  const pass2 =
    `${loud}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}` +
    `:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;

  // pass 2: normalize -> 48 kHz -> 5 ms fades (fade-out via reverse, so no duration probe is needed)
  const fades = `afade=t=in:d=${FADE_S},areverse,afade=t=in:d=${FADE_S},areverse`;
  const out = join(tmp, `dr_${family}.wav`);
  ff([
    ...inputs, '-filter_complex', `${graph(`${pass2},aresample=${SAMPLE_RATE},${fades}`)}[o]`, '-map', '[o]',
    '-ac', '1', '-ar', String(SAMPLE_RATE), '-c:a', 'pcm_s16le', '-map_metadata', '-1',
    '-fflags', '+bitexact', '-flags:a', '+bitexact', out,
  ]);

  const dur = readWavSeconds(out);
  if (dur < MIN_S || dur > MAX_S + 0.01) {
    throw new Error(`${family}: duration ${dur.toFixed(3)}s outside ${MIN_S}-${MAX_S}s (add/replace source clip)`);
  }
  return out;
}

function main(): void {
  const tmp = mkdtempSync(join(tmpdir(), 'dr-sounds-'));
  const publish = (from: string, family: SoundFamily) => {
    copyFileSync(from, join(OUT_WEB, `dr_${family}.wav`));
    copyFileSync(from, join(OUT_ANDROID, `dr_${family}.wav`));
  };
  try {
    // Palette clips first, then every aliased family copies its palette output.
    for (const family of new Set(Object.values(SOUND_PALETTE))) {
      if (!FROZEN.has(family)) publish(buildFamily(family, tmp), family);
    }
    for (const family of SOUND_FAMILIES) {
      const palette = SOUND_PALETTE[family];
      if (palette !== family) publish(join(OUT_WEB, `dr_${palette}.wav`), family);
      console.log(`ok  dr_${family}.wav <- ${palette}`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  writeLicenses();
}

main();

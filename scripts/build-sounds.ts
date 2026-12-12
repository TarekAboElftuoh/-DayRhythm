/**
 * Master the nine canonical clips as 48 kHz mono Vorbis (q6).
 * Run pnpm run build:sounds, or pnpm run build:sounds -- --check for a temporary export.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUND_PALETTE, type SoundAsset } from '../src/engines/audio/soundRegistry';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = join(ROOT, 'assets', 'sounds', 'src');
const OUT_WEB = join(ROOT, 'public', 'sounds');
const OUT_ANDROID = join(ROOT, 'native', 'android-webkit', 'app', 'src', 'main', 'res', 'raw');
const SAMPLE_RATE = 48_000;
const PEAK_RATE = 192_000;
const TRUE_PEAK = -1.5;
const ATTACK_S = 0.012;
const TARGET_LUFS: Readonly<Record<SoundAsset, number>> = {
  water: -18,
  habit_done: -18,
  medication: -18,
  prayer: -20,
  sunlight: -18,
  wake: -20,
  urgent: -18,
  sleep: -22,
  focus: -18,
};

function resolveFfmpeg(): string {
  try {
    const path: unknown = createRequire(import.meta.url)('ffmpeg-static');
    if (typeof path === 'string' && existsSync(path)) return path;
  } catch {
    // Use system FFmpeg when the optional binary is unavailable.
  }
  return 'ffmpeg';
}
const FFMPEG = resolveFfmpeg();

function ff(args: string[]): string {
  const result = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', '-y', ...args], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${args.join(' ')}\n${result.stderr}`);
  return result.stderr;
}

function prepareSource(asset: SoundAsset, work: string): string {
  const dir = join(SRC_DIR, asset === 'sunlight' ? 'general' : asset);
  const files = readdirSync(dir).filter((file) => /\.(wav|ogg|oga|opus|mp3|flac)$/i.test(file)).sort();
  if (!files.length) throw new Error(`No source clips in ${dir}`);

  const inputs = files.flatMap((file) => ['-i', join(dir, file)]);
  const mono = `aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=mono`;
  const start = 'silenceremove=start_periods=1:start_threshold=-60dB:start_silence=0.005:detection=peak';
  const tracks = files.map((_, index) => `[${index}:a]${mono},${start}[a${index}]`);
  const mix = files.map((_, index) => `[a${index}]`).join('');
  const source = files.length > 1
    ? `${tracks.join(';')};${mix}amix=inputs=${files.length}:normalize=0:duration=longest`
    : `[0:a]${mono},${start}`;
  // Keep the full decay. A short fade at EOF prevents a discontinuity in the source.
  const fades = `afade=d=${ATTACK_S}:curve=hsin,areverse,afade=d=0.02:curve=hsin,areverse`;
  const out = join(work, `${asset}.wav`);
  ff([...inputs, '-filter_complex', `${source},${fades}[out]`, '-map', '[out]', '-c:a', 'pcm_f32le', out]);
  return out;
}

function measure(file: string): { lufs: number; truePeak: number; shortTerm: boolean } {
  const log = ff(['-loglevel', 'info', '-i', file, '-af', 'ebur128=peak=true:framelog=info', '-f', 'null', '-']);
  let shortTermLufs = -Infinity;
  for (const frame of log.matchAll(/\bt:\s*([\d.]+)\s+TARGET:.*?\bS:\s*(-?[\d.]+)/g)) {
    if (Number(frame[1]) >= 2.99) shortTermLufs = Math.max(shortTermLufs, Number(frame[2]));
  }
  const integrated = Number(/Integrated loudness:\s*I:\s*(-?[\d.]+) LUFS/.exec(log)?.[1]);
  const truePeak = Number(/True peak:\s*Peak:\s*(-?[\d.]+) dBFS/.exec(log)?.[1]);
  const shortTerm = shortTermLufs > -120;
  // The short-term window needs three seconds. Use gated integrated LUFS for shorter clips.
  const lufs = shortTerm ? shortTermLufs : integrated;
  if (!Number.isFinite(lufs) || lufs <= -70 || !Number.isFinite(truePeak)) {
    throw new Error(`Could not measure audible signal in ${file}`);
  }
  return { lufs, truePeak, shortTerm };
}

function buildAsset(asset: SoundAsset, work: string): string {
  const source = prepareSource(asset, work);
  const out = join(work, `dr_${asset}.ogg`);
  const target = TARGET_LUFS[asset];
  let measured = measure(source);
  let gain = target - measured.lufs;
  let ceiling = TRUE_PEAK - 0.2;
  const safePeak = TRUE_PEAK - 0.1; // EBU R128 peak readout rounds to one decimal place.
  for (let attempt = 0; attempt < 14; attempt++) {
    const limit = Math.pow(10, ceiling / 20);
    const filters = [
      `volume=${gain}dB`,
      `aresample=${PEAK_RATE}`,
      `alimiter=limit=${limit}:attack=2:release=10:level=0:latency=1`,
      `aresample=${SAMPLE_RATE}`,
    ];
    ff(['-i', source, '-af', filters.join(','), '-c:a', 'libvorbis', '-q:a', '6', '-map_metadata', '-1', out]);

    // Vorbis can raise peaks. Measure the decoded output before publishing.
    measured = measure(out);
    const { lufs, truePeak, shortTerm } = measured;
    const error = target - lufs;
    if (truePeak <= safePeak && Math.abs(error) <= 0.21) {
      console.log(`ok  dr_${asset}.ogg  ${lufs} LUFS (${shortTerm ? 'short-term' : 'integrated'}), ${truePeak} dBTP`);
      return out;
    }
    if (truePeak > safePeak) ceiling -= truePeak - safePeak;
    // When the limiter is active, each dB of input gain yields less than 1 LU.
    gain += truePeak >= ceiling && Math.abs(error) > 1 ? error * 2 : error;
  }
  throw new Error(`dr_${asset}.ogg missed ${target} LUFS / ${TRUE_PEAK} dBTP: ${measured.lufs} LUFS, ${measured.truePeak} dBTP`);
}

function main(): void {
  const work = mkdtempSync(join(tmpdir(), 'dr-sounds-'));
  try {
    const clips = [...new Set(Object.values(SOUND_PALETTE))].map((asset) => ({
      asset,
      path: buildAsset(asset, work),
    }));
    if (process.argv.includes('--check')) return;

    for (const { asset, path } of clips) {
      copyFileSync(path, join(OUT_WEB, `dr_${asset}.ogg`));
      copyFileSync(path, join(OUT_ANDROID, `dr_${asset}.ogg`));
      // Android resource IDs are extensionless. Keep legacy alias IDs for native callers.
      rmSync(join(OUT_ANDROID, `dr_${asset}.wav`), { force: true });
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main();

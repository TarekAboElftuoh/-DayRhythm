/**
 * Foley normalization pipeline.
 * assets/sounds/src/<family>/*.{ogg,wav,...}  ->  mono / 48 kHz / 16-bit WAV
 *   public/sounds/dr_<family>.wav  +  native/android-webkit/app/src/main/res/raw/dr_<family>.wav (byte-identical)
 *
 * Per family: trim lead/trail silence -> (amix when several layers) -> cap 2.4 s ->
 * two-pass loudnorm (-16 LUFS, -1 dBTP; wake/sleep louder) -> 48 kHz -> 5 ms fades.
 * Families without sources are fetched from Openverse audio API (Freesound, CC0 only; 10 s timeout per request);
 * assets/sounds/LICENSES.md is regenerated from per-family sources.json.
 * Run: npm run build:sounds   (system ffmpeg or ffmpeg-static)
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = join(ROOT, 'assets', 'sounds', 'src');
const OUT_WEB = join(ROOT, 'public', 'sounds');
const OUT_ANDROID = join(ROOT, 'native', 'android-webkit', 'app', 'src', 'main', 'res', 'raw');

const FAMILIES = [
  'prayer', 'water', 'medication', 'sleep', 'wake', 'sunrise', 'noon_sun', 'sunset', 'sunlight_end',
  'movement', 'habit_done', 'focus', 'pomodoro', 'meal', 'meeting', 'charge', 'urgent', 'snooze', 'general',
] as const;

type Family = (typeof FAMILIES)[number];

const UA = 'DayRhythmSoundBuilder/1.0';
const API = 'https://api.openverse.org/v1/audio/';
const BAD = /speech|speak|voice|talk|word|pronunc|music|song|melody|loop|beat|synth|bell|chime|gong|piano|guitar|violin|flute|kalimba|sing|rooster|alarm/i;
const MIN_MS = 300;
const MAX_MS = 15000;
const QUERIES: Record<Family, string[]> = {
  water: ['water droplet', 'water drip', 'water pour', 'water drop'],
  medication: ['pill bottle', 'blister pack pill', 'tablet pill', 'capsule pill', 'bottle cap'],
  prayer: ['wooden beads click', 'wood tap'], wake: ['wooden door knock'],
  sleep: ['fabric rustle soft', 'cup placed on wood'], sunrise: ['window blinds open', 'wooden latch click'],
  noon_sun: ['cloth shake wind', 'wood snap'], sunset: ['wooden shutter close', 'wood latch'],
  sunlight_end: ['wood click soft'], movement: ['footsteps gravel'],
  habit_done: ['pencil writing paper', 'wood token tap'], focus: ['mechanical keyboard key', 'page turn book'],
  pomodoro: ['mechanical timer tick'], meal: ['ceramic plate cutlery'], meeting: ['door knock twice'],
  charge: ['plug socket click', 'switch click'], urgent: ['desk knock sharp', 'desk knock', 'knock table'],
  snooze: ['pillow pat', 'pillow', 'cushion fabric', 'bed fabric'],
  general: ['wooden drawer close', 'drawer close', 'wood tap', 'wood click'],
};

/** Per-family title gate: every regex must match the clip title (Batch 2 re-fetch). */
const TITLE_ALL: Partial<Record<Family, RegExp[]>> = {
  water: [/water/i, /drop|droplet|drip|pour/i],
  medication: [/pill|tablet|blister|capsule|bottle cap/i],
  snooze: [/pillow|cushion|bed|fabric/i],
  general: [/drawer|wood/i, /close|tap|click/i],
};
/** Per-family title rejects. */
const TITLE_NONE: Partial<Record<Family, RegExp>> = { snooze: /footstep/i };

interface SrcInfo { file: string; title: string; page: string; url: string; author: string; license: string; durationMs: number }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polite GET: 10 s timeout per attempt, 1 s spacing, backoff on 429/5xx. */
async function get(url: string): Promise<Response> {
  for (let i = 0; ; i++) {
    await sleep(1000 + i * 8000);
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
    if (r.ok) return r;
    if (i >= 3 || (r.status !== 429 && r.status < 500)) throw new Error(`HTTP ${r.status}`);
  }
}

async function candidates(family: Family): Promise<SrcInfo[]> {
  const out: SrcInfo[] = [];
  for (const q of QUERIES[family]) {
    try {
      const qs = new URLSearchParams({ source: 'freesound', license: 'cc0', q, page_size: '20' });
      const j: any = await (await get(`${API}?${qs}`)).json();
      for (const it of (j.results ?? []) as any[]) {
        const text = `${it.title ?? ''} ${(it.tags ?? []).map((t: any) => t.name).join(' ')}`;
        const dur = Number(it.duration ?? 0);
        if (String(it.license).toLowerCase() !== 'cc0' || !it.url || BAD.test(text)) continue;
        const title = String(it.title ?? '');
        if (!(TITLE_ALL[family] ?? []).every((re) => re.test(title)) || TITLE_NONE[family]?.test(title)) continue;
        if (dur < MIN_MS || dur > MAX_MS || out.some((c) => c.file.startsWith(it.id))) continue;
        out.push({
          file: `${it.id}.mp3`, title: String(it.title ?? '').replace(/\s+/g, ' ').trim(), page: it.foreign_landing_url ?? '',
          url: it.url, author: it.creator ?? 'Unknown', license: 'CC0', durationMs: dur,
        });
      }
      if (out.length) break;
    } catch (e) { console.error(`search "${q}": ${(e as Error).message}`); }
  }
  return out.sort((a, b) => Math.abs(a.durationMs - 1200) - Math.abs(b.durationMs - 1200));
}

const manifestPath = (family: Family) => join(SRC_DIR, family, 'sources.json');
const readManifest = (family: Family): SrcInfo[] =>
  existsSync(manifestPath(family)) ? (JSON.parse(readFileSync(manifestPath(family), 'utf8')) as SrcInfo[]) : [];

async function ensureSources(family: Family, tmp: string): Promise<void> {
  const dir = join(SRC_DIR, family);
  mkdirSync(dir, { recursive: true });
  const have = () => readdirSync(dir).filter((f) => /\.(wav|ogg|oga|opus|mp3|flac)$/i.test(f));
  if (have().length) return;
  const manifest: SrcInfo[] = [];
  for (const c of await candidates(family)) {
    const dest = join(dir, c.file);
    try {
      writeFileSync(dest, Buffer.from(await (await get(c.url)).arrayBuffer()));
      buildFamily(family, tmp); // validates decode + duration
      manifest.push(c);
      console.log(`got ${family}: ${c.title} (${c.durationMs}ms)`);
      break;
    } catch (e) {
      rmSync(dest, { force: true });
      console.error(`skip ${family}/${c.file}: ${(e as Error).message.split('\n')[0]}`);
    }
  }
  writeFileSync(manifestPath(family), JSON.stringify(manifest, null, 2) + '\n');
}

function writeLicenses(): void {
  const rows = FAMILIES.flatMap((f) =>
    readManifest(f).map((m) => `| ${f} | ${m.title.replace(/\|/g, '/')} | ${m.author.replace(/\|/g, '/')} | ${m.page} | CC0 |`));
  const md = [
    '# Sound asset licences', '',
    'Source clips: Freesound via Openverse, CC0 only. Normalized by `npm run build:sounds`.', '',
    '| Family | Title | Author | Freesound / Openverse URL | License |', '|---|---|---|---|---|', ...rows, '',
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
/** "Louder layered take": several src files are amix-ed and the family is normalized hotter (still <= -1 dBTP). */
const LUFS_OVERRIDE: Partial<Record<(typeof FAMILIES)[number], number>> = { wake: -14, sleep: -14 };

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

function sha(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function buildFamily(family: Family, tmp: string): string {
  const srcs = listSources(family);
  const lufs = LUFS_OVERRIDE[family] ?? TARGET_LUFS;
  const inputs = srcs.flatMap((s) => ['-i', s]);
  const n = srcs.length;
  const chains = srcs.map((_, i) => `[${i}:a]aresample=${SAMPLE_RATE},pan=mono|c0=0.5*c0+0.5*c1,${TRIM_BOTH}[a${i}]`);
  const mixIn = srcs.map((_, i) => `[a${i}]`).join('');
  const head = n > 1
    ? `${chains.join(';')};${mixIn}amix=inputs=${n}:normalize=0:duration=longest,apad=whole_dur=${MIN_S},atrim=0:${MAX_S}`
    : `${chains[0].replace('[a0]', '')},apad=whole_dur=${MIN_S},atrim=0:${MAX_S}`;
  const graph = (tail: string) => `${head},${tail}`;
  const loud = `loudnorm=I=${lufs}:TP=${TRUE_PEAK}:LRA=11`;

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

async function main(): Promise<void> {
  mkdirSync(OUT_WEB, { recursive: true });
  mkdirSync(OUT_ANDROID, { recursive: true });
  const known = new Set<string>(FAMILIES.map((f) => `dr_${f}.wav`));
  for (const f of readdirSync(OUT_ANDROID)) {
    if (/^dr_.*\.wav$/.test(f) && !known.has(f)) { rmSync(join(OUT_ANDROID, f)); console.log(`removed legacy ${f}`); }
  }
  const tmp = mkdtempSync(join(tmpdir(), 'dr-sounds-'));
  const failures: string[] = [];
  // --only=a,b : drop cached sources for those families and re-fetch; all others stay untouched.
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const only = onlyArg ? new Set(onlyArg.slice(7).split(',')) : null;
  try {
    for (const family of FAMILIES) {
      if (only && !only.has(family)) continue;
      if (only) rmSync(join(SRC_DIR, family), { recursive: true, force: true });
      try {
        await ensureSources(family, tmp);
        const built = buildFamily(family, tmp);
        const web = join(OUT_WEB, `dr_${family}.wav`);
        const android = join(OUT_ANDROID, `dr_${family}.wav`);
        copyFileSync(built, web);
        copyFileSync(built, android);
        if (sha(web) !== sha(android)) throw new Error(`${family}: web/android outputs differ`);
        console.log(`ok  dr_${family}.wav  ${readWavSeconds(web).toFixed(2)}s`);
      } catch (e) {
        failures.push((e as Error).message);
        console.error(`ERR ${family}: ${(e as Error).message.split('\n')[0]}`);
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    writeLicenses();
  }
  if (failures.length) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });

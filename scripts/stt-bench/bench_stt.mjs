/**
 * Egyptian Arabic STT bench: Sanad turbo INT8 vs whisper-tiny INT8 on sherpa-onnx, CPU only.
 * Usage: node scripts/stt-bench/bench_stt.mjs --audio <dir> [--runners a,b] [--threads 4] [--download]
 *        [--models <dir>] [--runtime <dir>] [--out <dir>] [--dry-run]
 * Runtime (kept outside the repo): npm install --prefix <runtime> sherpa-onnx-node@1.12.20 sherpa-onnx-<win|linux>-x64@1.12.20
 * Audio stays local. Pins come from `.handoff/local-ai-master-plan.md` (P5.0).
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, homedir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';

const TOKENS_SHA = 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126';
const RUNNERS = {
  sanad_turbo_int8: {
    repo: 'AhmedAttia3/sanad-egy-whisper-turbo-int8', rev: '6432eea126021eeea12d455932c23fab63c40b3b',
    encoder: ['egy-whisper-turbo-encoder.int8.onnx', 674622359, 'c8b1106104ad7838ed6357187ecc1e95e6d1198645c9b398b246b345015951b1'],
    decoder: ['egy-whisper-turbo-decoder.int8.onnx', 361070805, 'e6c339082ff82180051032e8714eeeaa66e4e313f2ec3a2c3ffb2919d8810aa7'],
    tokens: ['egy-whisper-turbo-tokens.txt', 816730, TOKENS_SHA],
  },
  whisper_tiny_int8: {
    repo: 'csukuangfj/sherpa-onnx-whisper-tiny', rev: '65176e2deb88badc814a94058666cadccc29b61c',
    encoder: ['tiny-encoder.int8.onnx', 12937772, 'd24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434'],
    decoder: ['tiny-decoder.int8.onnx', 89855401, 'd2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925'],
    tokens: ['tiny-tokens.txt', 816730, TOKENS_SHA],
  },
};
const PARTS = ['encoder', 'decoder', 'tokens'];
const cache = join(homedir(), '.cache', 'dayrhythm-stt');

export const normalize = (text) => text.normalize('NFKC').toLowerCase()
  .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf))
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** Lowest error rate over the reference and its accepted spellings, for words and characters separately. */
function score(prompt, hypothesis) {
  const hyp = normalize(hypothesis);
  const best = (split) => [prompt.text, ...(prompt.alts ?? [])].map((ref) => {
    const units = split(normalize(ref));
    return { edits: distance(units, split(hyp)), length: units.length };
  }).reduce((a, b) => (b.edits / b.length < a.edits / a.length ? b : a));
  return { word: best((s) => (s ? s.split(' ') : [])), char: best((s) => [...s]) };
}

function parseWav(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a RIFF/WAVE file');
  let format;
  for (let at = 12; at + 8 <= buffer.length;) {
    const id = buffer.toString('ascii', at, at + 4);
    const size = buffer.readUInt32LE(at + 4);
    const body = buffer.subarray(at + 8, at + 8 + size);
    if (id === 'fmt ') format = { tag: body.readUInt16LE(0), channels: body.readUInt16LE(2), rate: body.readUInt32LE(4), bits: body.readUInt16LE(14) };
    if (id === 'data') {
      if (!format || ![1, 0xfffe].includes(format.tag) || format.channels !== 1 || format.rate !== 16000 || format.bits !== 16) {
        throw new Error(`need 16000 Hz mono PCM16, got ${format ? `${format.rate} Hz, ${format.channels} ch, ${format.bits} bit, tag ${format.tag}` : 'no fmt chunk'}`);
      }
      const samples = new Float32Array(Math.floor(body.length / 2));
      for (let i = 0; i < samples.length; i++) samples[i] = body.readInt16LE(i * 2) / 32768;
      if (!samples.length) throw new Error('empty data chunk');
      return samples;
    }
    at += 8 + size + (size % 2);
  }
  throw new Error('no data chunk');
}

function loadClips(dir, prompts) {
  if (!dir || !existsSync(dir)) throw new Error(`Audio directory not found: ${dir ?? '(pass --audio <dir>)'}`);
  const clips = []; const missing = []; const bad = [];
  for (const prompt of prompts) {
    const file = join(dir, `${prompt.id}.wav`);
    if (!existsSync(file)) { missing.push(prompt.id); continue; }
    try { clips.push({ prompt, samples: parseWav(readFileSync(file)) }); } catch (error) { bad.push(`  ${prompt.id}.wav: ${error.message}`); }
  }
  if (bad.length) throw new Error(`Wrong audio format:\n${bad.join('\n')}\nConvert with: ffmpeg -i in.m4a -ar 16000 -ac 1 -c:a pcm_s16le <id>.wav`);
  if (!clips.length) throw new Error(`No clips in ${dir}. Expected files named <id>.wav, e.g. ${prompts[0].id}.wav`);
  if (missing.length) console.warn(`Missing ${missing.length} clip(s), skipped for every runner: ${missing.join(', ')}`);
  return { clips, missing };
}

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const block of createReadStream(file)) hash.update(block);
  return hash.digest('hex');
}

async function modelFiles(name, root, download) {
  const { repo, rev } = RUNNERS[name];
  const dir = join(root, name);
  const paths = {};
  for (const part of PARTS) {
    const [file, bytes, sha] = RUNNERS[name][part];
    const target = join(dir, file);
    const url = `https://huggingface.co/${repo}/resolve/${rev}/${file}`;
    if (!existsSync(target)) {
      if (!download) throw new Error(`${name}: missing ${target}\nRe-run with --download (${(bytes / 2 ** 20).toFixed(1)} MiB), or fetch ${url}`);
      mkdirSync(dir, { recursive: true });
      console.log(`Downloading ${file} (${(bytes / 2 ** 20).toFixed(1)} MiB)`);
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      await pipeline(Readable.fromWeb(response.body), createWriteStream(`${target}.part`));
      renameSync(`${target}.part`, target);
    }
    if (statSync(target).size !== bytes || (await sha256(target)) !== sha) throw new Error(`${target}: size or SHA-256 does not match the pin; delete it and re-download`);
    paths[part] = target;
  }
  return paths;
}

const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};

async function runRunner(sherpa, name, files, clips, threads) {
  const start = performance.now();
  const recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      whisper: { encoder: files.encoder, decoder: files.decoder, language: 'ar', task: 'transcribe' },
      tokens: files.tokens, numThreads: threads, provider: 'cpu', debug: 0,
    },
  });
  const loadSeconds = (performance.now() - start) / 1000;
  const decode = (samples) => {
    const stream = recognizer.createStream();
    stream.acceptWaveform({ sampleRate: 16000, samples });
    recognizer.decode(stream);
    return recognizer.getResult(stream).text.trim();
  };
  decode(clips[0].samples); // unmeasured warm-up
  return clips.map(({ prompt, samples }) => {
    const t0 = performance.now();
    const text = decode(samples);
    const ms = performance.now() - t0;
    const seconds = samples.length / 16000;
    console.log(`${name} ${prompt.id} ${Math.round(ms)} ms: ${text}`);
    return { runner: name, id: prompt.id, category: prompt.category, reference: prompt.text, hypothesis: text, ms, seconds, rtf: ms / 1000 / seconds, loadSeconds, ...score(prompt, text) };
  });
}

function summarize(rows) {
  const rate = (key) => (100 * rows.reduce((n, r) => n + r[key].edits, 0)) / rows.reduce((n, r) => n + r[key].length, 0);
  return `| ${rows[0].runner} | ${rows.length} | ${rate('word').toFixed(1)}% | ${rate('char').toFixed(1)}% | ${Math.round(median(rows.map((r) => r.ms)))} | ${median(rows.map((r) => r.rtf)).toFixed(3)} | ${rows[0].loadSeconds.toFixed(1)} |`;
}

function selfTest(prompts) {
  assert.equal(prompts.length, 20, 'expected 20 prompts');
  assert.equal(new Set(prompts.map((p) => p.id)).size, 20, 'duplicate prompt id');
  for (const p of prompts) assert.ok(p.id && p.category && [p.text, ...(p.alts ?? [])].every((t) => normalize(t)), `bad prompt ${p.id}`);
  assert.equal(normalize('أَإِآ ـ مَدْرَسَةٌ، على ٧!'), 'ااا مدرسه علي 7');
  assert.deepEqual(score({ text: 'اشرب مية كتير' }, 'أشرب ميه.').word, { edits: 1, length: 3 });
  assert.equal(score({ text: 'سبعة', alts: ['7'] }, '٧').word.edits, 0);
  assert.equal(score({ text: 'ابجد' }, 'ابج').char.edits, 1);
  const wav = (rate) => {
    const b = Buffer.alloc(48);
    b.write('RIFF', 0); b.writeUInt32LE(40, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
    b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt16LE(16, 34);
    b.write('data', 36); b.writeUInt32LE(4, 40); b.writeInt16LE(16384, 44);
    return b;
  };
  assert.equal(parseWav(wav(16000))[0], 0.5);
  assert.throws(() => parseWav(wav(44100)), /44100 Hz/);
}

async function main() {
  const { values } = parseArgs({ options: {
    audio: { type: 'string' }, models: { type: 'string', default: join(cache, 'models') }, runtime: { type: 'string', default: join(cache, 'runtime') },
    out: { type: 'string', default: join(cache, 'results') }, runners: { type: 'string', default: Object.keys(RUNNERS).join(',') },
    threads: { type: 'string', default: '4' }, download: { type: 'boolean' }, 'dry-run': { type: 'boolean' },
  } });
  const { prompts } = JSON.parse(readFileSync(new URL('./prompts_eg.json', import.meta.url), 'utf8'));
  const names = values.runners.split(',').map((n) => n.trim()).filter(Boolean);
  const unknown = names.filter((n) => !Object.hasOwn(RUNNERS, n));
  if (!names.length || unknown.length) throw new Error(`Unknown runner "${unknown.join(', ')}". Choose from: ${Object.keys(RUNNERS).join(', ')}`);
  const threads = Number(values.threads);
  if (!Number.isInteger(threads) || threads < 1) throw new Error('--threads must be a positive integer');

  if (values['dry-run']) {
    selfTest(prompts);
    if (values.audio) console.log(`Audio OK: ${loadClips(values.audio, prompts).clips.length} clip(s)`);
    console.log(`Dry run OK: 20 prompts, scoring and WAV self-tests passed. Runners: ${names.join(', ')}`);
    return;
  }
  const { clips, missing } = loadClips(values.audio, prompts);
  let sherpa;
  try { sherpa = createRequire(join(values.runtime, 'package.json'))('sherpa-onnx-node'); } catch (error) {
    throw new Error(`Cannot load sherpa-onnx-node from ${values.runtime}: ${error.message}\nInstall: npm install --prefix "${values.runtime}" sherpa-onnx-node@1.12.20 sherpa-onnx-${process.platform === 'win32' ? 'win' : process.platform}-${process.arch}@1.12.20`);
  }
  const files = {};
  for (const name of names) files[name] = await modelFiles(name, values.models, values.download);
  const rows = []; const table = [];
  for (const name of names) {
    const result = await runRunner(sherpa, name, files[name], clips, threads);
    rows.push(...result);
    table.push(summarize(result));
  }
  const markdown = [
    '## Egyptian STT bench', '',
    `Clips: ${clips.length}/${prompts.length}. CPU: ${cpus()[0]?.model.trim()}. Threads: ${threads}. Desktop CPU numbers, not phone numbers.`,
    ...(missing.length ? [`Missing: ${missing.join(', ')}`] : []), '',
    '| Runner | Clips | WER | CER | Median ms | Median RTF | Load s |', '|---|---|---|---|---|---|---|', ...table, '',
  ].join('\n');
  mkdirSync(values.out, { recursive: true });
  writeFileSync(join(values.out, 'results.jsonl'), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
  writeFileSync(join(values.out, 'summary.md'), markdown);
  console.log(`\n${markdown}\nWritten to ${values.out}`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });

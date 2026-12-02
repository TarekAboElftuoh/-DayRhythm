/**
 * Offline renderer: familySpecs.ts -> Android res/raw/dr_<family>.wav (44.1 kHz, 16-bit PCM, stereo).
 * Pure TS DSP mirroring tones.ts (sine layers, shelf -> lowpass -> dry/reverb -> compressor -> soft ceiling).
 * Deterministic. Run: npx tsx scripts/render-sounds.ts
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUND_FAMILIES, type SoundFamily } from '../src/engines/audio/soundRegistry';
import {
  BELL_DECAY_RATIOS, BELL_DETUNE_CENTS, BELL_GAINS, BELL_PANS, BELL_PARTIALS, FAMILY_SPECS,
  buildEnvelope, type VoiceSpec,
} from '../src/engines/audio/familySpecs';

export const SAMPLE_RATE = 44100;
export const TARGET_PEAK_DBFS = -3;
const FADE_IN_MS = 20;
const FADE_OUT_MS = 150;
const SILENCE_DB = -60;
const LEAD_S = 0.02;
const TAIL_S = 1.2; // reverb ring-out room before trimming
const SOFT_CEILING = Math.pow(10, -1 / 20);
const LEGACY_WAVS = ['dr_focus_work.wav', 'dr_meeting_event.wav', 'dr_sleep_suhoor.wav', 'dr_task.wav', 'dr_walk_health.wav'];

type Stereo = [Float32Array, Float32Array];
const clampPan = (p: number) => Math.max(-0.2, Math.min(0.2, p));

// ---------- biquad (RBJ, matches WebAudio filter shapes) ----------
interface Coef { b0: number; b1: number; b2: number; a1: number; a2: number }
function lowpassCoef(freq: number, qDb: number): Coef {
  const w0 = (2 * Math.PI * Math.min(freq, SAMPLE_RATE * 0.49)) / SAMPLE_RATE;
  const q = Math.pow(10, qDb / 20);
  const alpha = Math.sin(w0) / (2 * q);
  const c = Math.cos(w0);
  const a0 = 1 + alpha;
  return { b0: (1 - c) / 2 / a0, b1: (1 - c) / a0, b2: (1 - c) / 2 / a0, a1: (-2 * c) / a0, a2: (1 - alpha) / a0 };
}
function highshelfCoef(freq: number, gainDb: number): Coef {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * freq) / SAMPLE_RATE;
  const c = Math.cos(w0);
  const alpha = (Math.sin(w0) / 2) * Math.SQRT2; // slope S = 1
  const sq = 2 * Math.sqrt(A) * alpha;
  const a0 = A + 1 - (A - 1) * c + sq;
  return {
    b0: (A * (A + 1 + (A - 1) * c + sq)) / a0,
    b1: (-2 * A * (A - 1 + (A + 1) * c)) / a0,
    b2: (A * (A + 1 + (A - 1) * c - sq)) / a0,
    a1: (2 * (A - 1 - (A + 1) * c)) / a0,
    a2: (A + 1 - (A - 1) * c - sq) / a0,
  };
}
function biquad(x: Float32Array, coefAt: (i: number) => Coef, block = 32): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let k = coefAt(0);
  for (let i = 0; i < x.length; i++) {
    if (i % block === 0) k = coefAt(i);
    const xi = x[i];
    const yi = k.b0 * xi + k.b1 * x1 + k.b2 * x2 - k.a1 * y1 - k.a2 * y2;
    x2 = x1; x1 = xi; y2 = y1; y1 = yi;
    y[i] = yi;
  }
  return y;
}

// ---------- voices ----------
function sineLayer(
  out: Stereo, t0: number, v: VoiceSpec, freq: number, amp: number, decayScale: number,
  detuneCents: number, pan: number, extra?: { vibrato?: boolean; swell?: boolean }
): void {
  const { curve, totalMs } = buildEnvelope(v, decayScale);
  const dur = totalMs / 1000;
  const start = Math.round(t0 * SAMPLE_RATE);
  const n = Math.round(dur * SAMPLE_RATE);
  const swellDepth = extra?.swell ? v.swellDepth ?? 0.15 : 0;
  const norm = amp / (1 + swellDepth);
  const x = (clampPan(pan) + 1) / 2;
  const gl = Math.cos((x * Math.PI) / 2);
  const gr = Math.sin((x * Math.PI) / 2);
  const slideEnd = v.slideToHz ? (v.slideMs ?? totalMs * 0.75) / 1000 : 0;
  const detuneMul = Math.pow(2, detuneCents / 1200);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let f = freq;
    if (v.slideToHz) f = t >= slideEnd ? v.slideToHz : freq * Math.pow(v.slideToHz / freq, t / slideEnd);
    let cents = 0;
    if (extra?.vibrato) cents = 4 * Math.sin(2 * Math.PI * 5 * t);
    phase += (2 * Math.PI * f * detuneMul * (cents ? Math.pow(2, cents / 1200) : 1)) / SAMPLE_RATE;
    const pos = (curve.length - 1) * (i / Math.max(1, n));
    const i0 = Math.floor(pos);
    const env = curve[i0] + (curve[Math.min(curve.length - 1, i0 + 1)] - curve[i0]) * (pos - i0);
    let s = Math.sin(phase) * env * norm;
    if (swellDepth > 0) s *= 1 + swellDepth * Math.sin(2 * Math.PI * (v.swellHz ?? 0.3) * t);
    const idx = start + i;
    if (idx >= out[0].length) break;
    out[0][idx] += s * gl;
    out[1][idx] += s * gr;
  }
}

function renderVoice(out: Stereo, base: number, v: VoiceSpec): void {
  const t0 = base + v.startMs / 1000;
  const pan = v.pan ?? 0;
  switch (v.timbre) {
    case 'bell': {
      const cap = v.capHz ?? 3800;
      const sum = BELL_GAINS.reduce((a, b) => a + b, 0);
      BELL_PARTIALS.forEach((ratio, i) => {
        const f = v.freq * ratio;
        if (f > cap) return;
        sineLayer(out, t0, v, f, (v.peak * BELL_GAINS[i]) / sum, BELL_DECAY_RATIOS[i], BELL_DETUNE_CENTS[i], clampPan(pan + BELL_PANS[i]));
      });
      break;
    }
    case 'marimba': {
      const sum = 1.3;
      sineLayer(out, t0, v, v.freq, v.peak / sum, 1, 0, pan);
      sineLayer(out, t0, v, v.freq * 2, (v.peak * 0.3) / sum, 0.5, 0, pan);
      break;
    }
    case 'pad':
      sineLayer(out, t0, v, v.freq, v.peak, 1, v.detuneCents ?? 0, pan, { vibrato: true });
      break;
    default:
      sineLayer(out, t0, v, v.freq, v.peak, 1, v.detuneCents ?? 0, pan, { swell: Boolean(v.swellHz) });
  }
}

// ---------- reverb (same seeded IR as tones.ts, WebAudio convolver normalisation) ----------
function makeReverbIR(): Float32Array[] {
  const len = Math.floor(SAMPLE_RATE * 0.9);
  let seed = 12345;
  const chans: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const d = new Float32Array(len);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed / 4294967296) * 2 - 1;
      lp += 0.35 * (noise - lp);
      d[i] = lp * Math.pow(1 - i / len, 3);
    }
    chans.push(d);
  }
  let sumSq = 0;
  for (const d of chans) for (let i = 0; i < d.length; i++) sumSq += d[i] * d[i];
  const power = Math.sqrt(sumSq / (chans.length * len));
  const scale = (power > 0 ? 1 / power : 1) * Math.pow(10, -58 / 20);
  for (const d of chans) for (let i = 0; i < d.length; i++) d[i] *= scale;
  return chans;
}

function fft(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? -2 : 2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** Mono send -> stereo wet (WebAudio convolver with a 2-channel IR on a mono input = L*irL, R*irR). */
function convolve(x: Float32Array, ir: Float32Array[]): Stereo {
  const size = 1 << Math.ceil(Math.log2(x.length + ir[0].length));
  const xr = new Float64Array(size), xi = new Float64Array(size);
  x.forEach((v, i) => { xr[i] = v; });
  fft(xr, xi, false);
  return ir.map((h) => {
    const hr = new Float64Array(size), hi = new Float64Array(size);
    h.forEach((v, i) => { hr[i] = v; });
    fft(hr, hi, false);
    const yr = new Float64Array(size), yi = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      yr[i] = xr[i] * hr[i] - xi[i] * hi[i];
      yi[i] = xr[i] * hi[i] + xi[i] * hr[i];
    }
    fft(yr, yi, true);
    const o = new Float32Array(x.length);
    for (let i = 0; i < o.length; i++) o[i] = yr[i];
    return o;
  }) as Stereo;
}

// ---------- master: compressor + soft ceiling ----------
function compress(ch: Stereo): void {
  const thr = -14, knee = 12, ratio = 2.5;
  const atk = Math.exp(-1 / (0.01 * SAMPLE_RATE));
  const rel = Math.exp(-1 / (0.25 * SAMPLE_RATE));
  let env = 0;
  for (let i = 0; i < ch[0].length; i++) {
    const lvl = Math.max(Math.abs(ch[0][i]), Math.abs(ch[1][i]));
    env = lvl > env ? atk * env + (1 - atk) * lvl : rel * env + (1 - rel) * lvl;
    const db = 20 * Math.log10(Math.max(env, 1e-9));
    let over = db - thr;
    let gainDb = 0;
    if (2 * over > knee) gainDb = -(over * (1 - 1 / ratio));
    else if (2 * over > -knee) { over += knee / 2; gainDb = -((1 - 1 / ratio) * over * over) / (2 * knee); }
    const g = Math.pow(10, gainDb / 20);
    ch[0][i] *= g; ch[1][i] *= g;
  }
  for (const c of ch) for (let i = 0; i < c.length; i++) c[i] = SOFT_CEILING * Math.tanh(c[i] / SOFT_CEILING);
}

// ---------- family render ----------
export function renderFamily(family: SoundFamily): { left: Float32Array; right: Float32Array } {
  const spec = FAMILY_SPECS[family];
  const endS = Math.max(...spec.voices.map((v) => (v.startMs + v.attackMs + (v.holdMs ?? 0) + v.decayMs) / 1000)) + LEAD_S;
  const len = Math.ceil((endS + TAIL_S) * SAMPLE_RATE);
  const bus: Stereo = [new Float32Array(len), new Float32Array(len)];
  for (const v of spec.voices) renderVoice(bus, LEAD_S, v);

  // Per-burst lowpass (static or exponential sweep), stereo.
  const lpCoef = (i: number): Coef => {
    if (spec.lowpassSweep) {
      const s = spec.lowpassSweep;
      const t = Math.min(1, Math.max(0, (i / SAMPLE_RATE - LEAD_S) / (s.ms / 1000)));
      return lowpassCoef(s.fromHz * Math.pow(s.toHz / s.fromHz, t), 0.5);
    }
    return lowpassCoef(spec.lowpassHz as number, 0.5);
  };
  const headed: Stereo = spec.lowpassHz || spec.lowpassSweep
    ? [biquad(bus[0], lpCoef), biquad(bus[1], lpCoef)] : bus;

  const wet = Math.min(1, Math.max(0, spec.reverb));
  const shelf = highshelfCoef(6000, -3), lp75 = lowpassCoef(7500, 0.5), lp4 = lowpassCoef(4000, 0);
  const master: Stereo = [new Float32Array(len), new Float32Array(len)];
  const dry: Stereo = [new Float32Array(len), new Float32Array(len)];
  for (let c = 0; c < 2; c++) for (let i = 0; i < len; i++) dry[c][i] = headed[c][i] * (1 - wet);
  for (let c = 0; c < 2; c++) {
    const d = biquad(biquad(dry[c], () => shelf), () => lp75);
    master[c].set(d);
  }
  if (wet > 0) {
    // WebAudio convolver sums channels to mono (up-mix rule for 2ch -> 2ch IR keeps stereo); use L+R mono send.
    const send = new Float32Array(len);
    for (let i = 0; i < len; i++) send[i] = (headed[0][i] + headed[1][i]) * 0.5 * wet;
    const w = convolve(send, makeReverbIR());
    for (let c = 0; c < 2; c++) {
      const f = biquad(w[c], () => lp4);
      for (let i = 0; i < len; i++) master[c][i] += f[i];
    }
  }
  compress(master);
  return finalize(master);
}

/** Trim trailing silence, 20 ms fade-in / 150 ms fade-out (cosine), normalise to -3 dBFS peak. */
function finalize(ch: Stereo): { left: Float32Array; right: Float32Array } {
  let peak = 0;
  for (const c of ch) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
  const floor = peak * Math.pow(10, SILENCE_DB / 20);
  let end = ch[0].length;
  while (end > 0 && Math.abs(ch[0][end - 1]) < floor && Math.abs(ch[1][end - 1]) < floor) end--;
  const fi = Math.round((FADE_IN_MS / 1000) * SAMPLE_RATE);
  const fo = Math.round((FADE_OUT_MS / 1000) * SAMPLE_RATE);
  const out = ch.map((c) => c.slice(0, end)) as Stereo;
  for (const c of out) {
    for (let i = 0; i < Math.min(fi, end); i++) c[i] *= 0.5 * (1 - Math.cos((Math.PI * i) / fi));
    for (let i = 0; i < Math.min(fo, end); i++) c[end - 1 - i] *= 0.5 * (1 - Math.cos((Math.PI * i) / fo));
  }
  let p2 = 0;
  for (const c of out) for (let i = 0; i < c.length; i++) p2 = Math.max(p2, Math.abs(c[i]));
  const k = p2 > 0 ? Math.pow(10, TARGET_PEAK_DBFS / 20) / p2 : 1;
  for (const c of out) for (let i = 0; i < c.length; i++) c[i] *= k;
  return { left: out[0], right: out[1] };
}

export function encodeWav16(left: Float32Array, right: Float32Array): Buffer {
  const n = left.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24); buf.writeUInt32LE(SAMPLE_RATE * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  const q = (x: number) => Math.max(-32767, Math.min(32767, Math.round(x * 32767)));
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(q(left[i]), 44 + i * 4);
    buf.writeInt16LE(q(right[i]), 46 + i * 4);
  }
  return buf;
}

const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '../native/android-webkit/app/src/main/res/raw');
mkdirSync(outDir, { recursive: true });
for (const family of SOUND_FAMILIES) {
  const { left, right } = renderFamily(family);
  writeFileSync(resolve(outDir, `dr_${family}.wav`), encodeWav16(left, right));
  console.log(`dr_${family}.wav ${(left.length / SAMPLE_RATE).toFixed(2)}s`);
}
for (const f of LEGACY_WAVS) rmSync(resolve(outDir, f), { force: true });

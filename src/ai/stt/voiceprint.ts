/**
 * On-device voiceprint: how a voice sounds (pitch and timbre), never what it said.
 * A light tone check for convenience, not a security lock: a close voice or a recording can pass.
 */
import { WAV_SAMPLE_RATE } from './audioSamples';

export interface VoiceprintProfile {
  v: 1;
  vector: number[];
  /** Lowest cosine similarity that still counts as this voice. */
  threshold: number;
  samples: number;
  createdAtIso: string;
}
export interface VoiceprintMatch { matched: boolean; score: number }

const FFT = 512;
const HOP = 160;
const MELS = 26;
const CEPSTRA = 12;
/** 0.4 s of real speech is the least that says anything about a voice. */
const MIN_FRAMES = 40;
const MIN_THRESHOLD = 0.8;
const MAX_THRESHOLD = 0.9;

const window_ = Float64Array.from({ length: FFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT - 1)));
const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);
const EDGES = Array.from({ length: MELS + 2 }, (_, i) => {
  const at = mel(100) + ((mel(7000) - mel(100)) * i) / (MELS + 1);
  return (700 * (10 ** (at / 2595) - 1) * FFT) / WAV_SAMPLE_RATE;
});

function powerSpectrum(pcm: Float32Array, start: number): Float64Array {
  const re = new Float64Array(FFT);
  const im = new Float64Array(FFT);
  for (let i = 0, j = 0; i < FFT; i++) {
    re[j] = pcm[start + i] * window_[i];
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
  }
  for (let size = 2; size <= FFT; size <<= 1) {
    const half = size >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos((-2 * Math.PI * k) / size);
      const s = Math.sin((-2 * Math.PI * k) / size);
      for (let a = k; a < FFT; a += size) {
        const b = a + half;
        const x = re[b] * c - im[b] * s;
        const y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }
  return Float64Array.from({ length: FFT / 2 + 1 }, (_, i) => re[i] ** 2 + im[i] ** 2);
}

function cepstra(power: Float64Array): number[] {
  const logs = Array.from({ length: MELS }, (_, m) => {
    let sum = 1e-10;
    for (let k = Math.ceil(EDGES[m]); k < EDGES[m + 2]; k++) {
      sum += power[k] * (k < EDGES[m + 1]
        ? (k - EDGES[m]) / (EDGES[m + 1] - EDGES[m])
        : (EDGES[m + 2] - k) / (EDGES[m + 2] - EDGES[m + 1]));
    }
    return Math.log(sum);
  });
  // c0 is loudness, so it is skipped.
  return Array.from({ length: CEPSTRA }, (_, c) =>
    logs.reduce((sum, value, m) => sum + value * Math.cos((Math.PI * (c + 1) * (m + 0.5)) / MELS), 0) / MELS);
}

/** Autocorrelation pitch in Hz (70-400), or 0 for an unvoiced frame. */
function pitch(pcm: Float32Array, start: number): number {
  const minLag = Math.floor(WAV_SAMPLE_RATE / 400);
  const maxLag = Math.floor(WAV_SAMPLE_RATE / 70);
  const scores = new Float64Array(maxLag + 2);
  let best = 0;
  for (let lag = minLag; lag <= maxLag + 1; lag++) {
    let cross = 0; let a = 1e-9; let b = 1e-9;
    for (let i = start; i < start + FFT - lag; i++) {
      cross += pcm[i] * pcm[i + lag]; a += pcm[i] ** 2; b += pcm[i + lag] ** 2;
    }
    scores[lag] = cross / Math.sqrt(a * b);
    best = Math.max(best, scores[lag]);
  }
  if (best < 0.6) return 0;
  // The first strong peak is the pitch; later ones are its octaves.
  for (let lag = minLag + 1; lag <= maxLag; lag++) {
    if (scores[lag] >= best * 0.9 && scores[lag] >= scores[lag - 1] && scores[lag] >= scores[lag + 1]) return WAV_SAMPLE_RATE / lag;
  }
  return 0;
}

const mean = (list: readonly number[]) => list.reduce((sum, x) => sum + x, 0) / (list.length || 1);
const deviation = (list: readonly number[]) => {
  const center = mean(list);
  return Math.sqrt(mean(list.map((x) => (x - center) ** 2)));
};
const median = (list: readonly number[]) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;

/** Speech frames only: well above the quietest part of the clip and not near-silent. */
function speechFrames(pcm: Float32Array): number[] {
  const starts: number[] = [];
  const levels: number[] = [];
  for (let start = 0; start + FFT <= pcm.length; start += HOP) {
    let sum = 0;
    for (let i = start; i < start + FFT; i++) sum += pcm[i] ** 2;
    starts.push(start);
    levels.push(Math.sqrt(sum / FFT));
  }
  const loud = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.95)] ?? 0;
  const gate = Math.max(0.002, loud * 0.12);
  return starts.filter((_, i) => levels[i] > gate);
}

/** Speaker features from 16 kHz mono samples, or undefined when there is not enough voiced speech. */
export function extractVoiceVector(pcm: Float32Array): number[] | undefined {
  const frames = speechFrames(pcm);
  if (frames.length < MIN_FRAMES) return undefined;
  const rows: number[][] = [];
  const centroids: number[] = [];
  const pitches: number[] = [];
  frames.forEach((start, i) => {
    const power = powerSpectrum(pcm, start);
    rows.push(cepstra(power));
    let weighted = 0; let total = 1e-12;
    power.forEach((value, k) => { weighted += value * k; total += value; });
    centroids.push(Math.log2(((weighted / total) * WAV_SAMPLE_RATE) / FFT + 1));
    const hz = i % 2 ? 0 : pitch(pcm, start);
    if (hz) pitches.push(Math.log2(hz));
  });
  if (pitches.length < 8) return undefined;
  const column = (c: number) => rows.map((row) => row[c]);
  const index = Array.from({ length: CEPSTRA }, (_, c) => c);
  // Fixed scales keep pitch, timbre and brightness comparable, so no part drowns the rest in the cosine.
  return [
    ...index.map((c) => mean(column(c)) * 2),
    ...index.map((c) => (deviation(column(c)) - 0.3) * 1.5),
    (median(pitches) - Math.log2(160)) * 3,
    deviation(pitches),
    (mean(centroids) - Math.log2(900)) * 0.8,
  ];
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) return 0;
  const dot = a.reduce((sum, x, i) => sum + x * b[i], 0);
  return dot / (Math.hypot(...a) * Math.hypot(...b) || 1);
}

const average = (vectors: readonly number[][]) => vectors[0].map((_, i) => mean(vectors.map((vector) => vector[i])));

/** Mean vector of the enrolled phrases. The threshold follows how much this voice varies between them. */
export function buildVoiceprint(vectors: readonly number[][], now = new Date()): VoiceprintProfile | undefined {
  if (vectors.length < 3) return undefined;
  const scores = vectors.map((vector, i) => cosineSimilarity(vector, average(vectors.filter((_, j) => j !== i))));
  const threshold = Math.min(MAX_THRESHOLD, Math.max(MIN_THRESHOLD, mean(scores) - 2 * deviation(scores) - 0.02));
  return { v: 1, vector: average(vectors), threshold, samples: vectors.length, createdAtIso: now.toISOString() };
}

export function verifyVoiceprint(pcm: Float32Array, profile: VoiceprintProfile): VoiceprintMatch {
  const vector = extractVoiceVector(pcm);
  if (!vector) return { matched: false, score: 0 };
  const score = cosineSimilarity(vector, profile.vector);
  return { matched: score >= profile.threshold, score };
}

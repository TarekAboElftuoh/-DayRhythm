import type { SoundFamily } from './soundRegistry';

/**
 * Single source of truth for the 15 alert sound families.
 * Pure data + pure helpers (no Web Audio, no DOM) so the offline Node WAV renderer reads the exact same specs.
 */

export type VoiceTimbre = 'pure' | 'bell' | 'pad' | 'marimba';
export type EnvShape = 'exp' | 'cos';

export interface VoiceSpec {
  timbre: VoiceTimbre;
  freq: number;
  startMs: number;
  /** Per-voice peak (<= 0.18). */
  peak: number;
  attackMs: number;
  holdMs?: number;
  /** Time after hold until gain reaches exactly 0 (includes the fade-out tail). */
  decayMs: number;
  /** exp = bell-like decay with cosine tail; cos = pure cosine fade. */
  shape?: EnvShape;
  /** Cosine fade-out tail for exp shape (default 150). */
  fadeMs?: number;
  slideToHz?: number;
  slideMs?: number;
  /** Static detune in cents (pad layers). */
  detuneCents?: number;
  /** Slow amplitude swell LFO (pure voices). */
  swellHz?: number;
  swellDepth?: number;
  /** Stereo position -1..1 (kept within +-0.2). */
  pan?: number;
  /** Bell partial ceiling in Hz (default 3800). */
  capHz?: number;
}

export interface FamilySpec {
  /** Burst-level reverb send, 0 = fully dry. */
  reverb: number;
  lowpassHz?: number;
  lowpassSweep?: { fromHz: number; toHz: number; ms: number };
  voices: VoiceSpec[];
}

export const BELL_PARTIALS = [1, 2.76, 5.4] as const;
export const BELL_GAINS = [1, 0.25, 0.08] as const;
export const BELL_DECAY_RATIOS = [1, 0.5, 0.25] as const;
export const BELL_DETUNE_CENTS = [0, 3, -3] as const;
export const BELL_PANS = [0, 0.2, -0.2] as const;
export const MIN_ATTACK_MS = 12;
export const STOP_PAD_MS = 60;

const bell = (freq: number, startMs: number, o: Partial<VoiceSpec> = {}): VoiceSpec => ({
  timbre: 'bell', freq, startMs, peak: 0.12, attackMs: MIN_ATTACK_MS, decayMs: 700, shape: 'exp', ...o,
});
const pure = (freq: number, startMs: number, o: Partial<VoiceSpec> = {}): VoiceSpec => ({
  timbre: 'pure', freq, startMs, peak: 0.1, attackMs: 40, decayMs: 600, shape: 'cos', ...o,
});
const pad = (freq: number, startMs: number, o: Partial<VoiceSpec> = {}): VoiceSpec => ({
  timbre: 'pad', freq, startMs, peak: 0.09, attackMs: 400, decayMs: 1600, shape: 'cos', ...o,
});
const marimba = (freq: number, startMs: number, o: Partial<VoiceSpec> = {}): VoiceSpec => ({
  timbre: 'marimba', freq, startMs, peak: 0.12, attackMs: MIN_ATTACK_MS, decayMs: 90 + 150, shape: 'exp', ...o,
});

type AliasFamily = 'habit_done' | 'urgent' | 'snooze' | 'sunlight_end';
const BASE_SPECS: Record<Exclude<SoundFamily, AliasFamily>, FamilySpec> = {
  prayer: {
    reverb: 0,
    lowpassHz: 2000,
    voices: [
      pure(392, 0, { peak: 0.16, attackMs: 90, holdMs: 500, decayMs: 300, swellHz: 0.3, swellDepth: 0.15 }),
      pure(440, 650, { peak: 0.16, attackMs: 90, holdMs: 500, decayMs: 300, swellHz: 0.3, swellDepth: 0.15 }),
    ],
  },
  water: {
    // Spec asked 10% reverb; master rule keeps water dry.
    reverb: 0,
    voices: [
      pure(480, 0, { peak: 0.14, attackMs: 12, decayMs: 140, slideToHz: 900, slideMs: 60 }),
      pure(480, 120, { peak: 0.14 * 0.25, attackMs: 12, decayMs: 140, slideToHz: 900, slideMs: 60 }),
    ],
  },
  medication: {
    reverb: 0.1,
    voices: [
      bell(784, 0, { peak: 0.12, decayMs: 350 }),
      bell(784, 130, { peak: 0.12, decayMs: 350 }),
      bell(1046, 260, { peak: 0.12, decayMs: 378 }),
    ],
  },
  sleep: {
    reverb: 0.25,
    lowpassHz: 1800,
    voices: [
      pad(175, 0, { attackMs: 400, decayMs: 2000, detuneCents: -4, pan: -0.15 }),
      pad(220, 0, { attackMs: 400, decayMs: 2000, detuneCents: 0, pan: 0 }),
      pad(262, 0, { attackMs: 400, decayMs: 2000, detuneCents: 4, pan: 0.15 }),
      pure(330, 700, { peak: 0.09, attackMs: 120, decayMs: 900, pan: 0.1 }),
      pure(262, 1300, { peak: 0.09, attackMs: 120, decayMs: 1100, pan: -0.1 }),
    ],
  },
  wake: {
    reverb: 0.1,
    voices: [
      bell(523, 0, { decayMs: 700, attackMs: 20, capHz: 1600 }),
      bell(659, 350, { decayMs: 700, attackMs: 20, capHz: 1600 }),
      bell(784, 700, { decayMs: 1200, attackMs: 20, capHz: 1600 }),
    ],
  },
  sunrise: {
    reverb: 0.15,
    lowpassSweep: { fromHz: 1200, toHz: 4000, ms: 1400 },
    voices: [
      pad(261, 0, { peak: 0.09, attackMs: 500, decayMs: 1300, slideToHz: 392, slideMs: 1400, detuneCents: -5, pan: -0.15 }),
      pad(261, 0, { peak: 0.09, attackMs: 500, decayMs: 1300, slideToHz: 392, slideMs: 1400, detuneCents: 5, pan: 0.15 }),
      bell(523, 700, { peak: 0.1, decayMs: 900 }),
    ],
  },
  noon_sun: {
    reverb: 0.15,
    voices: [
      bell(784, 0, { peak: 0.12, decayMs: 900 }),
      bell(988, 180, { peak: 0.12, decayMs: 900 }),
    ],
  },
  sunset: {
    reverb: 0.25,
    lowpassSweep: { fromHz: 3500, toHz: 1200, ms: 1600 },
    voices: [
      pad(131, 0, { peak: 0.07, attackMs: 300, decayMs: 1300, pan: 0 }),
      pure(440, 0, { peak: 0.1, attackMs: 40, decayMs: 600, pan: 0.1 }),
      pure(392, 280, { peak: 0.1, attackMs: 40, decayMs: 600, pan: -0.1 }),
      pure(330, 560, { peak: 0.1, attackMs: 40, decayMs: 600, pan: 0.1 }),
      pure(262, 840, { peak: 0.1, attackMs: 40, decayMs: 650, pan: -0.1 }),
    ],
  },
  movement: {
    reverb: 0,
    voices: [
      marimba(330, 0, { pan: -0.1 }),
      marimba(330, 150, { pan: 0.1 }),
      marimba(392, 300, { pan: -0.1 }),
      marimba(523, 450, { pan: 0.1, decayMs: 320 }),
    ],
  },
  focus: {
    reverb: 0,
    voices: [
      // 20 ms soft tick (12 ms cosine attack + short release).
      pure(1200, 0, { peak: 0.08, attackMs: 12, decayMs: 30, shape: 'cos' }),
      pure(660, 60, { peak: 0.12, attackMs: 80, holdMs: 500, decayMs: 400 }),
    ],
  },
  pomodoro: {
    reverb: 0.1,
    voices: [
      bell(880, 0, { decayMs: 600, capHz: 2600 }),
      bell(1175, 260, { decayMs: 600, capHz: 2600 }),
    ],
  },
  meal: {
    reverb: 0.2,
    lowpassHz: 2500,
    voices: [
      bell(392, 0, { attackMs: 25, decayMs: 900 }),
      bell(523, 300, { attackMs: 25, decayMs: 900 }),
    ],
  },
  meeting: {
    reverb: 0.1,
    voices: [
      bell(698, 0, { decayMs: 650 }),
      bell(880, 220, { decayMs: 700 }),
    ],
  },
  charge: {
    reverb: 0.1,
    voices: [
      pure(659, 0, { peak: 0.09, attackMs: 14, decayMs: 300 }),
      pure(830, 110, { peak: 0.09, attackMs: 14, decayMs: 300 }),
      pure(988, 220, { peak: 0.09, attackMs: 14, decayMs: 320 }),
      pure(1319, 340, { peak: 0.09, attackMs: 16, decayMs: 700 }),
    ],
  },
  general: {
    reverb: 0.1,
    voices: [
      bell(587, 0, { peak: 0.11, decayMs: 520 }),
      bell(784, 180, { peak: 0.11, decayMs: 560 }),
    ],
  },
};

/** Synth fallback for families that ship WAV-only foley (aliases of the closest base spec). */
export const FAMILY_SPECS: Record<SoundFamily, FamilySpec> = {
  ...BASE_SPECS,
  habit_done: BASE_SPECS.movement,
  urgent: BASE_SPECS.wake,
  snooze: BASE_SPECS.general,
  sunlight_end: BASE_SPECS.sunset,
};

export const MIN_BURST_MS = 600;
export const MAX_BURST_MS = 2400;

export function voiceEndMs(v: VoiceSpec): number {
  return v.startMs + v.attackMs + (v.holdMs ?? 0) + v.decayMs;
}

/** Real audible length of a family burst (ms), clamped to 0.6-2.4 s. */
export function familyDurationMs(family: SoundFamily): number {
  const end = Math.max(...FAMILY_SPECS[family].voices.map(voiceEndMs));
  return Math.min(MAX_BURST_MS, Math.max(MIN_BURST_MS, Math.round(end)));
}

/** Sum of voice peaks if every voice overlapped (worst case, pre-master). */
export function familyPeakSum(family: SoundFamily): number {
  return FAMILY_SPECS[family].voices.reduce((s, v) => s + v.peak, 0);
}

/**
 * Click-free envelope: starts and ends at exactly 0.
 * Raised-cosine attack, optional hold, then exp (cosine tail) or cosine decay. `decayScale` shrinks the decay
 * for upper bell partials.
 */
export function buildEnvelope(
  v: Pick<VoiceSpec, 'attackMs' | 'holdMs' | 'decayMs' | 'shape' | 'fadeMs'>,
  decayScale = 1,
  stepMs = 2
): { curve: Float32Array; totalMs: number } {
  const a = Math.max(MIN_ATTACK_MS, v.attackMs);
  const h = v.holdMs ?? 0;
  const d = Math.max(20, v.decayMs * decayScale);
  const total = a + h + d;
  const n = Math.max(3, Math.ceil(total / stepMs) + 1);
  const curve = new Float32Array(n);
  const fade = Math.min(v.fadeMs ?? 150, d);
  for (let i = 0; i < n; i++) {
    const t = Math.min(total, i * stepMs);
    let y: number;
    if (t < a) {
      y = 0.5 * (1 - Math.cos((Math.PI * t) / a));
    } else if (t < a + h) {
      y = 1;
    } else {
      const x = (t - a - h) / d;
      if (v.shape === 'exp') {
        const tailStart = 1 - fade / d;
        const tail = x >= tailStart ? 0.5 * (1 + Math.cos((Math.PI * (x - tailStart)) / (1 - tailStart))) : 1;
        y = Math.exp(-4.6 * x) * tail;
      } else {
        y = 0.5 * (1 + Math.cos(Math.PI * x));
      }
    }
    curve[i] = y;
  }
  curve[0] = 0;
  curve[n - 1] = 0;
  return { curve, totalMs: total };
}

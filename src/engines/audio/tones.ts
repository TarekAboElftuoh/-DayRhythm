import { ActiveSanctuaryState } from '../../types/dayrhythm';
import { SoundRepeatSetting, TaskSoundCategory } from '../../types/dayrhythm';
import { DEFAULT_SOUND_REPEATS, audioState, getCtx, stopContinuousAlert } from './state';
import { vibrateAlertCue, vibratePattern } from '../../services/hapticBridge';
import { SoundFamily, resolveSoundFamily } from './soundRegistry';

const DESKTOP_VOLUME_KEY = 'dayrhythm_desktop_volume_v1';
/** Base output boost (~+7 dB). Per-note peaks stay unchanged; the compressor guards against clipping. */
const BASE_OUTPUT_GAIN = 2.2;
const DESKTOP_VOLUME_MAX = 1.5;

/** Desktop/web volume multiplier (0..1.5). Not used on the Android APK. */
export function getDesktopVolume(): number {
  if (typeof window === 'undefined') return 1;
  try {
    const raw = window.localStorage.getItem(DESKTOP_VOLUME_KEY);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? Math.min(DESKTOP_VOLUME_MAX, Math.max(0, n)) : 1;
  } catch {
    return 1;
  }
}

export function setDesktopVolume(value: number): void {
  const v = Math.min(DESKTOP_VOLUME_MAX, Math.max(0, value));
  try {
    window.localStorage.setItem(DESKTOP_VOLUME_KEY, String(v));
  } catch {
    // ignore storage failure
  }
}

export function isNativeAndroidRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean((window as Window & { DayRhythmNative?: unknown }).DayRhythmNative);
}

const outputMasters = new WeakMap<AudioContext, GainNode>();

/** Master gain -> compressor -> destination, one per context. Level follows the desktop volume. */
function getOutputNode(ctx: AudioContext): GainNode {
  let master = outputMasters.get(ctx);
  if (!master) {
    master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -3;
    comp.knee.value = 4;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    // Clean limiter just under full scale so a boosted volume stays loud without clipping.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.1;
    master.connect(comp);
    comp.connect(limiter);
    limiter.connect(ctx.destination);
    outputMasters.set(ctx, master);
  }
  master.gain.value = BASE_OUTPUT_GAIN * (isNativeAndroidRuntime() ? 1 : getDesktopVolume());
  return master;
}

let previewCtx: AudioContext | null = null;

/**
 * Preview for the settings card. Creates/resumes its own context synchronously inside the
 * click handler, so it works even when the shared alert context was never created.
 */
export function previewFamilyBurst(family: SoundFamily): void {
  if (typeof window === 'undefined') return;
  if (!previewCtx) {
    const Ctor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    previewCtx = new Ctor();
  }
  const ctx = previewCtx;
  const run = () => playFamilyBurst(ctx, family);
  if (ctx.state === 'suspended') {
    void ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

export function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  wave: OscillatorType,
  peakGain: number,
  slideToFreq?: number,
  attackSec: number = 0.025
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, now);
  if (slideToFreq) {
    osc.frequency.exponentialRampToValueAtTime(slideToFreq, now + durationSec * 0.75);
  }
  gain.gain.setValueAtTime(0.0008, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + attackSec);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(getOutputNode(ctx));
  osc.start(now);
  osc.stop(now + durationSec + 0.03);
}

/** One soft wooden tap: a short filtered noise burst plus a brief low body thump. No pitch glide, no overtones. */
function scheduleWoodTap(ctx: AudioContext, startOffsetSec: number, peakGain: number) {
  const now = ctx.currentTime + startOffsetSec;
  const out = getOutputNode(ctx);
  const len = Math.floor(ctx.sampleRate * 0.06);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 850;
  bp.Q.value = 3;
  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, now);
  nGain.gain.exponentialRampToValueAtTime(peakGain, now + 0.003);
  nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
  noise.connect(bp);
  bp.connect(nGain);
  nGain.connect(out);
  noise.start(now);
  noise.stop(now + 0.06);

  const body = ctx.createOscillator();
  const bGain = ctx.createGain();
  body.type = 'sine';
  body.frequency.setValueAtTime(190, now);
  body.frequency.exponentialRampToValueAtTime(140, now + 0.06);
  bGain.gain.setValueAtTime(0.0001, now);
  bGain.gain.exponentialRampToValueAtTime(peakGain * 0.7, now + 0.004);
  bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
  body.connect(bGain);
  bGain.connect(out);
  body.start(now);
  body.stop(now + 0.08);
}

/**
 * Audible length of each family burst (ms). Must cover the last note's end,
 * since repeat and continuous gaps are derived from it.
 */
const FAMILY_BURST_MS: Record<SoundFamily, number> = {
  prayer: 450,
  water: 300,
  medication: 720,
  sleep: 2550,
  wake: 650,
  sunrise: 1200,
  noon_sun: 750,
  sunset: 950,
  movement: 880,
  focus: 780,
  pomodoro: 850,
  meal: 900,
  meeting: 780,
  charge: 900,
  general: 520,
};

/** Synthesises one burst of the given family. Each family differs in register, contour and rhythm. */
export function playFamilyBurst(ctx: AudioContext, family: SoundFamily): void {
  switch (family) {
    case 'prayer':
      // Soft wood tap: two gentle, warm wooden knocks ~180ms apart. No melody, no bell overtones.
      scheduleWoodTap(ctx, 0, 0.5);
      scheduleWoodTap(ctx, 0.18, 0.42);
      break;
    case 'water':
      // One crisp natural droplet: a single sine pop with a fast upward pitch sweep, no repeat.
      scheduleTone(ctx, 650, 0, 0.14, 'sine', 0.16, 1500, 0.003);
      break;
    case 'medication':
      // Two quick pips then a longer ring.
      scheduleTone(ctx, 987.77, 0, 0.1, 'triangle', 0.09, undefined, 0.005);
      scheduleTone(ctx, 987.77, 0.14, 0.1, 'triangle', 0.09, undefined, 0.005);
      scheduleTone(ctx, 1318.5, 0.3, 0.4, 'sine', 0.09, undefined, 0.01);
      break;
    case 'sleep':
      // Soft low lullaby pad (F-A-C) with a slow swell and a gently falling melody.
      scheduleTone(ctx, 174.61, 0, 2.0, 'sine', 0.06, undefined, 0.35);
      scheduleTone(ctx, 220.0, 0, 2.0, 'sine', 0.045, undefined, 0.35);
      scheduleTone(ctx, 261.63, 0, 2.0, 'triangle', 0.03, undefined, 0.35);
      scheduleTone(ctx, 392.0, 0.8, 0.9, 'sine', 0.05, undefined, 0.2);
      scheduleTone(ctx, 329.63, 1.4, 1.1, 'sine', 0.045, undefined, 0.25);
      break;
    case 'wake':
      // Bright, high, fast ascending arpeggio.
      scheduleTone(ctx, 1046.5, 0, 0.14, 'triangle', 0.09, undefined, 0.006);
      scheduleTone(ctx, 1318.5, 0.1, 0.14, 'triangle', 0.09, undefined, 0.006);
      scheduleTone(ctx, 1568.0, 0.2, 0.14, 'triangle', 0.09, undefined, 0.006);
      scheduleTone(ctx, 2093.0, 0.32, 0.3, 'sine', 0.08, undefined, 0.006);
      break;
    case 'sunrise':
      // Dawn: slow-swelling rising major triad.
      scheduleTone(ctx, 523.25, 0, 0.6, 'sine', 0.07, undefined, 0.1);
      scheduleTone(ctx, 659.25, 0.14, 0.7, 'sine', 0.07, undefined, 0.1);
      scheduleTone(ctx, 783.99, 0.28, 0.9, 'sine', 0.07, undefined, 0.12);
      break;
    case 'noon_sun':
      // Noon: bright solar bell with an octave shimmer.
      scheduleTone(ctx, 783.99, 0, 0.26, 'triangle', 0.09);
      scheduleTone(ctx, 1567.98, 0, 0.18, 'sine', 0.025, undefined, 0.004);
      scheduleTone(ctx, 987.77, 0.12, 0.3, 'sine', 0.09, undefined, 0.004);
      scheduleTone(ctx, 1174.66, 0.24, 0.48, 'sine', 0.09, undefined, 0.004);
      break;
    case 'sunset':
      // Sunset: descending amber phrase that sinks at the end, over a low warm root.
      scheduleTone(ctx, 440.0, 0, 0.38, 'sine', 0.08, undefined, 0.06);
      scheduleTone(ctx, 349.23, 0.16, 0.42, 'sine', 0.08, undefined, 0.06);
      scheduleTone(ctx, 293.66, 0.34, 0.6, 'sine', 0.075, 277.18, 0.06);
      scheduleTone(ctx, 146.83, 0.34, 0.6, 'sine', 0.04, undefined, 0.12);
      break;
    case 'movement':
      // Walking rhythm: two steps, then a lift.
      scheduleTone(ctx, 329.63, 0, 0.12, 'triangle', 0.09, undefined, 0.008);
      scheduleTone(ctx, 329.63, 0.18, 0.12, 'triangle', 0.09, undefined, 0.008);
      scheduleTone(ctx, 392.0, 0.36, 0.14, 'triangle', 0.09, undefined, 0.008);
      scheduleTone(ctx, 523.25, 0.56, 0.3, 'triangle', 0.1, undefined, 0.008);
      break;
    case 'focus':
      // Two crisp clicks, then a steady sustained tone.
      scheduleTone(ctx, 1760, 0, 0.05, 'sine', 0.07, undefined, 0.003);
      scheduleTone(ctx, 1760, 0.12, 0.05, 'sine', 0.07, undefined, 0.003);
      scheduleTone(ctx, 880, 0.26, 0.5, 'sine', 0.09, undefined, 0.03);
      scheduleTone(ctx, 1760, 0.26, 0.5, 'sine', 0.02, undefined, 0.03);
      break;
    case 'pomodoro':
      // Kitchen-timer ding: bell-like fundamental and overtone, then a second strike.
      scheduleTone(ctx, 880, 0, 0.5, 'sine', 0.09, undefined, 0.005);
      scheduleTone(ctx, 1760, 0, 0.25, 'sine', 0.02, undefined, 0.005);
      scheduleTone(ctx, 1318.5, 0.22, 0.6, 'sine', 0.08, undefined, 0.005);
      scheduleTone(ctx, 2637, 0.22, 0.3, 'sine', 0.012, undefined, 0.005);
      break;
    case 'meal':
      // Warm dinner gong, followed by a rising second note.
      scheduleTone(ctx, 392.0, 0, 0.5, 'sine', 0.09, undefined, 0.01);
      scheduleTone(ctx, 784.0, 0, 0.3, 'sine', 0.02, undefined, 0.01);
      scheduleTone(ctx, 523.25, 0.25, 0.6, 'sine', 0.08, undefined, 0.015);
      break;
    case 'meeting':
      // Calendar ding-dong-ding.
      scheduleTone(ctx, 698.46, 0, 0.3, 'sine', 0.1, undefined, 0.01);
      scheduleTone(ctx, 523.25, 0.2, 0.3, 'sine', 0.1, undefined, 0.01);
      scheduleTone(ctx, 698.46, 0.4, 0.36, 'sine', 0.1, undefined, 0.01);
      break;
    case 'charge':
      // Crystalline ascending E-major power-up.
      scheduleTone(ctx, 659.25, 0, 0.22, 'triangle', 0.12, undefined, 0.01);
      scheduleTone(ctx, 830.61, 0.11, 0.24, 'triangle', 0.12, undefined, 0.01);
      scheduleTone(ctx, 987.77, 0.22, 0.28, 'sine', 0.12, undefined, 0.01);
      scheduleTone(ctx, 1318.51, 0.34, 0.52, 'sine', 0.13, undefined, 0.01);
      scheduleTone(ctx, 1975.53, 0.36, 0.42, 'sine', 0.04, undefined, 0.01);
      break;
    case 'general':
    default:
      scheduleTone(ctx, 587.33, 0, 0.28, 'sine', 0.08);
      scheduleTone(ctx, 880.0, 0.16, 0.32, 'sine', 0.08);
      break;
  }
}

function playBurstWhenReady(
  ctx: AudioContext,
  family: SoundFamily,
  gen: number
): void {
  if (ctx.state === 'running') {
    playFamilyBurst(ctx, family);
    return;
  }
  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (gen === audioState.alertPlayGeneration && ctx.state === 'running') {
          playFamilyBurst(ctx, family);
        }
      })
      .catch(() => {});
  }
}

/**
 * Plays a distinct, recognizable audio signature for each sound family with smooth breathing gaps
 * between repeats so consecutive chimes never clash (1x..4x or continuous up to 60s).
 * Pass `family` to pick the sound explicitly; otherwise it is resolved from `category`/`soundKey`.
 */
export function playTaskSignature(
  category: TaskSoundCategory,
  options?: {
    bypassSanctuary?: boolean;
    sanctuary?: ActiveSanctuaryState;
    repeatCount?: SoundRepeatSetting;
    alertId?: string;
    ringPauseSeconds?: number;
    /** Capsule sound pref: 'none' = silent; 'default'/unset = per-kind signature. */
    soundKey?: string;
    /** Resolved sound family; when omitted it is derived from `category` and `soundKey`. */
    family?: SoundFamily;
  }
): { playedAudio: boolean; vibrated: boolean; isContinuous: boolean } {
  const sanctuary = options?.sanctuary;
  if (!options?.bypassSanctuary && sanctuary && sanctuary.type !== 'none') {
    if (sanctuary.vibrateOnly && vibrateAlertCue([70, 50, 70], 'heavy')) {
      return { playedAudio: false, vibrated: true, isContinuous: false };
    }
    return { playedAudio: false, vibrated: false, isContinuous: false };
  }
  if (options?.soundKey === 'none') {
    return { playedAudio: false, vibrated: false, isContinuous: options?.repeatCount === 'continuous' };
  }

  const ctx = getCtx();
  if (!ctx) return { playedAudio: false, vibrated: false, isContinuous: false };

  const family: SoundFamily =
    options?.family ?? resolveSoundFamily({ kind: category, soundKey: options?.soundKey });

  stopContinuousAlert();
  const gen = audioState.alertPlayGeneration;
  audioState.lastPlayedAlertId = options?.alertId ?? null;

  const repeat: SoundRepeatSetting = options?.repeatCount ?? 1;
  playBurstWhenReady(ctx, family, gen);

  const burstMs = FAMILY_BURST_MS[family];
  const pauseSec =
    typeof options?.ringPauseSeconds === 'number' && Number.isFinite(options.ringPauseSeconds)
      ? Math.min(6, Math.max(1, Math.round(options.ringPauseSeconds * 2) / 2))
      : 2;
  const pauseMs = pauseSec * 1000;

  if (repeat === 'continuous' && typeof window !== 'undefined') {
    const loopMs = burstMs + pauseMs;
    audioState.activeContinuousInterval = window.setInterval(() => {
      const c = getCtx();
      if (c) playBurstWhenReady(c, family, gen);
      vibratePattern([120, 80, 120]);
    }, loopMs);
    // Stop after 1 minute cleanly so card can auto-snooze for 5 minutes if unacknowledged
    audioState.activeContinuousSafetyTimeout = window.setTimeout(() => {
      stopContinuousAlert();
    }, 60_000);
    return { playedAudio: true, vibrated: false, isContinuous: true };
  }

  if (typeof repeat === 'number' && repeat > 1 && typeof window !== 'undefined') {
    const gapMs = burstMs + pauseMs;
    const clamped = Math.min(4, Math.max(1, Math.round(repeat)));
    for (let i = 1; i < clamped; i++) {
      const id = window.setTimeout(() => {
        const c = getCtx();
        if (c) playBurstWhenReady(c, family, gen);
      }, i * gapMs);
      audioState.activeRepeatTimers.push(id);
    }
  }

  return { playedAudio: true, vibrated: false, isContinuous: false };
}

import { ActiveSanctuaryState } from '../../types/dayrhythm';
import { SoundRepeatSetting, TaskSoundCategory } from '../../types/dayrhythm';
import { DEFAULT_SOUND_REPEATS, audioState, getCtx, stopContinuousAlert } from './state';
import { vibrateAlertCue, vibratePattern } from '../../services/hapticBridge';
import { SoundFamily, resolveSoundFamily } from './soundRegistry';
import {
  BELL_DECAY_RATIOS, BELL_DETUNE_CENTS, BELL_GAINS, BELL_PANS, BELL_PARTIALS, FAMILY_SPECS,
  MIN_ATTACK_MS, STOP_PAD_MS, buildEnvelope, familyDurationMs, type VoiceSpec,
} from './familySpecs';

const DESKTOP_VOLUME_KEY = 'dayrhythm_desktop_volume_v1';
/** Master gain is volume only; loudness is balanced per family in familySpecs. */
const BASE_OUTPUT_GAIN = 1.0;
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

const SOFT_CEILING = Math.pow(10, -1 / 20); // -1 dBFS

interface OutputChain {
  /** Dry voice-sum bus (shelf -> lowpass -> master). */
  dryIn: GainNode;
  /** Reverb send (convolver -> 4 kHz lowpass -> master). */
  wetIn: ConvolverNode;
  master: GainNode;
}

const outputChains = new WeakMap<AudioContext, OutputChain>();

function makeReverbIR(ctx: AudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 0.9);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  let seed = 12345;
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = (seed / 4294967296) * 2 - 1;
      lp += 0.35 * (noise - lp);
      d[i] = lp * Math.pow(1 - i / len, 3);
    }
  }
  return buf;
}

function makeSoftCeilingCurve(): Float32Array {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = SOFT_CEILING * Math.tanh(x / SOFT_CEILING);
  }
  return curve;
}

/**
 * voice bus -> highshelf(-3 dB @ 6 kHz) -> lowpass(7.5 kHz) -> [dry + reverb send] -> master gain (volume only)
 * -> one compressor -> tanh soft ceiling (-1 dBFS) -> destination. One chain per context.
 */
function getOutputChain(ctx: AudioContext): OutputChain {
  let chain = outputChains.get(ctx);
  if (!chain) {
    const dryIn = ctx.createGain();
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 6000;
    shelf.gain.value = -3;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7500;
    lp.Q.value = 0.5;
    const wetIn = ctx.createConvolver();
    wetIn.buffer = makeReverbIR(ctx);
    const wetLp = ctx.createBiquadFilter();
    wetLp.type = 'lowpass';
    wetLp.frequency.value = 4000;
    const master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 2.5;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = makeSoftCeilingCurve() as Float32Array<ArrayBuffer>;
    ceiling.oversample = '2x';
    dryIn.connect(shelf);
    shelf.connect(lp);
    lp.connect(master);
    wetIn.connect(wetLp);
    wetLp.connect(master);
    master.connect(comp);
    comp.connect(ceiling);
    ceiling.connect(ctx.destination);
    chain = { dryIn, wetIn, master };
    outputChains.set(ctx, chain);
  }
  chain.master.gain.value = BASE_OUTPUT_GAIN * (isNativeAndroidRuntime() ? 1 : getDesktopVolume());
  return chain;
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

function clampPan(p: number): number {
  return Math.max(-0.2, Math.min(0.2, p));
}

/** One sine oscillator with a click-free envelope (starts/ends at exactly 0) into `dest`. */
function sineLayer(
  ctx: AudioContext,
  dest: AudioNode,
  t0: number,
  v: VoiceSpec,
  freq: number,
  amp: number,
  decayScale: number,
  detuneCents: number,
  pan: number,
  extra?: { vibrato?: boolean; swell?: boolean }
): void {
  const { curve, totalMs } = buildEnvelope(v, decayScale);
  const dur = totalMs / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (v.slideToHz) {
    const slideEnd = t0 + (v.slideMs ?? totalMs * 0.75) / 1000;
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(v.slideToHz, slideEnd);
  }
  osc.detune.value = detuneCents;
  const swellDepth = extra?.swell ? v.swellDepth ?? 0.15 : 0;
  const scaled = new Float32Array(curve.length);
  const norm = amp / (1 + swellDepth);
  for (let i = 0; i < curve.length; i++) scaled[i] = curve[i] * norm;
  gain.gain.setValueAtTime(0, t0);
  gain.gain.setValueCurveAtTime(scaled, t0, dur);
  const stopAt = t0 + dur + STOP_PAD_MS / 1000;

  let tail: AudioNode = osc;
  osc.connect(gain);
  tail = gain;
  if (swellDepth > 0) {
    const swellGain = ctx.createGain();
    swellGain.gain.value = 1;
    const lfo = ctx.createOscillator();
    const lfoAmt = ctx.createGain();
    lfo.frequency.value = v.swellHz ?? 0.3;
    lfoAmt.gain.value = swellDepth;
    lfo.connect(lfoAmt);
    lfoAmt.connect(swellGain.gain);
    lfo.start(t0);
    lfo.stop(stopAt);
    tail.connect(swellGain);
    tail = swellGain;
  }
  if (extra?.vibrato) {
    const lfo = ctx.createOscillator();
    const lfoAmt = ctx.createGain();
    lfo.frequency.value = 5;
    lfoAmt.gain.value = 4; // +-4 cents
    lfo.connect(lfoAmt);
    lfoAmt.connect(osc.detune);
    lfo.start(t0);
    lfo.stop(stopAt);
  }
  if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.value = clampPan(pan);
    tail.connect(p);
    tail = p;
  }
  tail.connect(dest);
  osc.start(t0);
  osc.stop(stopAt);
}

/** Schedules one spec voice (pure / bell / pad / marimba) into `dest` at `base` seconds. */
function playVoice(ctx: AudioContext, dest: AudioNode, base: number, v: VoiceSpec): void {
  const t0 = base + v.startMs / 1000;
  const pan = v.pan ?? 0;
  switch (v.timbre) {
    case 'bell': {
      const cap = v.capHz ?? 3800;
      const sum = BELL_GAINS.reduce((a, b) => a + b, 0);
      BELL_PARTIALS.forEach((ratio, i) => {
        const f = v.freq * ratio;
        if (f > cap) return;
        sineLayer(ctx, dest, t0, v, f, (v.peak * BELL_GAINS[i]) / sum, BELL_DECAY_RATIOS[i],
          BELL_DETUNE_CENTS[i], clampPan(pan + BELL_PANS[i]));
      });
      break;
    }
    case 'marimba': {
      const sum = 1.3;
      sineLayer(ctx, dest, t0, v, v.freq, v.peak / sum, 1, 0, pan);
      sineLayer(ctx, dest, t0, v, v.freq * 2, (v.peak * 0.3) / sum, 0.5, 0, pan);
      break;
    }
    case 'pad':
      sineLayer(ctx, dest, t0, v, v.freq, v.peak, 1, v.detuneCents ?? 0, pan, { vibrato: true });
      break;
    case 'pure':
    default:
      sineLayer(ctx, dest, t0, v, v.freq, v.peak, 1, v.detuneCents ?? 0, pan, { swell: Boolean(v.swellHz) });
      break;
  }
}

/** Legacy single-note helper (used by chimes.ts); routed through the click-free pure voice, dry. */
export function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  _wave: OscillatorType,
  peakGain: number,
  slideToFreq?: number,
  attackSec: number = 0.025
) {
  const chain = getOutputChain(ctx);
  playVoice(ctx, chain.dryIn, ctx.currentTime, {
    timbre: 'pure',
    freq,
    startMs: startOffsetSec * 1000,
    peak: Math.min(0.18, peakGain),
    attackMs: Math.max(MIN_ATTACK_MS, attackSec * 1000),
    decayMs: durationSec * 1000,
    shape: 'cos',
    slideToHz: slideToFreq,
  });
}

/** Audible length of each family burst (ms), derived from the spec table. Repeat/continuous gaps use it. */
const FAMILY_BURST_MS = Object.fromEntries(
  (Object.keys(FAMILY_SPECS) as SoundFamily[]).map((f) => [f, familyDurationMs(f)])
) as Record<SoundFamily, number>;

/** Synthesises one burst of the given family from its spec. */
export function playFamilyBurst(ctx: AudioContext, family: SoundFamily): void {
  const spec = FAMILY_SPECS[family] ?? FAMILY_SPECS.general;
  const chain = getOutputChain(ctx);
  const base = ctx.currentTime + 0.02;
  const bus = ctx.createGain();
  let head: AudioNode = bus;
  if (spec.lowpassHz || spec.lowpassSweep) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    if (spec.lowpassSweep) {
      const s = spec.lowpassSweep;
      lp.frequency.setValueAtTime(s.fromHz, base);
      lp.frequency.exponentialRampToValueAtTime(s.toHz, base + s.ms / 1000);
    } else {
      lp.frequency.value = spec.lowpassHz as number;
    }
    bus.connect(lp);
    head = lp;
  }
  const wet = Math.min(1, Math.max(0, spec.reverb));
  if (wet < 1) {
    const dry = ctx.createGain();
    dry.gain.value = 1 - wet;
    head.connect(dry);
    dry.connect(chain.dryIn);
  }
  if (wet > 0) {
    const send = ctx.createGain();
    send.gain.value = wet;
    head.connect(send);
    send.connect(chain.wetIn);
  }
  for (const v of spec.voices) playVoice(ctx, bus, base, v);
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

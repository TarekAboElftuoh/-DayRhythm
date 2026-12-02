import { ActiveSanctuaryState } from '../../types/dayrhythm';
import { SoundRepeatSetting, TaskSoundCategory } from '../../types/dayrhythm';
import { DEFAULT_SOUND_REPEATS, audioState, getCtx, stopContinuousAlert } from './state';
import { vibrateAlertCue, vibratePattern } from '../../services/hapticBridge';
import { SoundFamily, resolveSoundFamily } from './soundRegistry';

const DESKTOP_VOLUME_KEY = 'dayrhythm_desktop_volume_v1';
/** Master gain is volume only; loudness is normalized in the WAV clips (build-sounds). */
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
 * clip source -> highshelf(-3 dB @ 6 kHz) -> lowpass(7.5 kHz) -> [dry + reverb send] -> master gain (volume only)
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
  const run = () => void playFamilyBurst(ctx, family);
  if (ctx.state === 'suspended') {
    void ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

const SOUND_BASE_URL = '/sounds';
/** Used for repeat spacing only when a clip failed to load (offline / missing file). */
const FALLBACK_BURST_MS = 1200;
const bufferCache = new Map<SoundFamily, Promise<AudioBuffer | null>>();

/** fetch + decode `dr_<family>.wav` once per family; failures are not cached so a later call retries. */
function loadFamilyBuffer(ctx: AudioContext, family: SoundFamily): Promise<AudioBuffer | null> {
  let p = bufferCache.get(family);
  if (!p) {
    p = fetch(`${SOUND_BASE_URL}/dr_${family}.wav`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((ab) => ctx.decodeAudioData(ab))
      .catch(() => {
        bufferCache.delete(family);
        return null;
      });
    bufferCache.set(family, p);
  }
  return p;
}

/**
 * Plays the family's organic foley clip through the shared output chain.
 * Resolves with the clip length in ms (from the decoded AudioBuffer), or 0 when it could not load.
 */
export async function playFamilyBurst(ctx: AudioContext, family: SoundFamily): Promise<number> {
  const buf = await loadFamilyBuffer(ctx, family);
  if (!buf) return 0;
  const chain = getOutputChain(ctx);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(chain.dryIn);
  audioState.activeSources.add(src);
  src.onended = () => audioState.activeSources.delete(src);
  src.start(ctx.currentTime + 0.02);
  return Math.round(buf.duration * 1000);
}

async function playBurstWhenReady(ctx: AudioContext, family: SoundFamily, gen: number): Promise<number> {
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return 0;
    }
    if (gen !== audioState.alertPlayGeneration) return 0;
  }
  // A slow first fetch/decode must not let a dismissed or superseded alert sound afterwards.
  await loadFamilyBuffer(ctx, family);
  if (gen !== audioState.alertPlayGeneration) return 0;
  return ctx.state === 'running' ? playFamilyBurst(ctx, family) : 0;
}

/** Repeat spacing for one alert: pause clamped to 1–6 s (0.5 steps, default 2), numeric repeats capped at 4. */
export function planRings(repeat: SoundRepeatSetting, ringPauseSeconds: number | undefined, clipMs: number) {
  const pauseSec =
    typeof ringPauseSeconds === 'number' && Number.isFinite(ringPauseSeconds)
      ? Math.min(6, Math.max(1, Math.round(ringPauseSeconds * 2) / 2))
      : 2;
  const gapMs = (clipMs || FALLBACK_BURST_MS) + pauseSec * 1000;
  const count = repeat === 'continuous' ? 1 : Math.min(4, Math.max(1, Math.round(repeat)));
  /** Start offsets of the rings after the first, relative to the first. */
  const offsetsMs = Array.from({ length: count - 1 }, (_, i) => (i + 1) * gapMs);
  return { gapMs, offsetsMs };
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
    stopContinuousAlert(); // a muted alert still supersedes the one ringing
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
  const isContinuous = repeat === 'continuous' && typeof window !== 'undefined';

  // Repeat spacing uses the decoded clip length, so it is known only after the first burst loads.
  void playBurstWhenReady(ctx, family, gen).then((clipMs) => {
    if (typeof window === 'undefined' || gen !== audioState.alertPlayGeneration) return;
    const { gapMs, offsetsMs } = planRings(repeat, options?.ringPauseSeconds, clipMs);

    if (repeat === 'continuous') {
      audioState.activeContinuousInterval = window.setInterval(() => {
        const c = getCtx();
        if (c) void playBurstWhenReady(c, family, gen);
        vibratePattern([120, 80, 120]);
      }, gapMs);
      // Stop after 1 minute cleanly so card can auto-snooze for 5 minutes if unacknowledged
      audioState.activeContinuousSafetyTimeout = window.setTimeout(() => {
        stopContinuousAlert();
      }, 60_000);
      return;
    }

    for (const offset of offsetsMs) {
      const id = window.setTimeout(() => {
        const c = getCtx();
        if (c) void playBurstWhenReady(c, family, gen);
      }, offset);
      audioState.activeRepeatTimers.push(id);
    }
  });

  return { playedAudio: true, vibrated: false, isContinuous };
}

import { ActiveSanctuaryState } from '../../types/dayrhythm';
import { SoundRepeatSetting, TaskSoundCategory } from '../../types/dayrhythm';
import { audioState, getCtx, stopContinuousAlert } from './state';
import { vibrateAlertCue, vibratePattern } from '../../services/hapticBridge';
import { SOUND_PALETTE, type SoundAsset, type SoundFamily, resolveSoundFamily } from './soundRegistry';
import { getAndroidBridge } from '../../services/nativeBridgeTypes';

const DESKTOP_VOLUME_KEY = 'dayrhythm_desktop_volume_v1';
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
  return Boolean(getAndroidBridge());
}

const SOFT_CEILING = Math.pow(10, -1 / 20); // -1 dBFS
const SOFT_KNEE = Math.pow(10, -1.5 / 20); // leave mastered clips at unity
const KNEE_WIDTH = SOFT_CEILING - SOFT_KNEE;

const outputChains = new WeakMap<AudioContext, GainNode>();

function makeSoftCeilingCurve(): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const excess = Math.abs(x) - SOFT_KNEE;
    curve[i] = excess <= 0
      ? x
      : Math.sign(x) * (SOFT_KNEE + KNEE_WIDTH * Math.tanh(excess / KNEE_WIDTH));
  }
  return curve;
}

function getOutputChain(ctx: AudioContext): GainNode {
  let master = outputChains.get(ctx);
  if (!master) {
    master = ctx.createGain();
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = makeSoftCeilingCurve();
    master.connect(ceiling);
    ceiling.connect(ctx.destination);
    outputChains.set(ctx, master);
  }
  master.gain.value = isNativeAndroidRuntime() ? 1 : getDesktopVolume();
  return master;
}

/** Reuse the shared alert context inside the settings click handler. */
export function previewFamilyBurst(family: SoundFamily): void {
  if (typeof window === 'undefined') return;
  const ctx = getCtx();
  if (!ctx) return;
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
const bufferCache = new WeakMap<AudioContext, Map<SoundAsset, Promise<AudioBuffer | null>>>();

async function decodeAsset(ctx: AudioContext, asset: SoundAsset): Promise<AudioBuffer | null> {
  const wav = asset === 'sunlight' ? 'dr_general.wav' : `dr_${asset}.wav`;
  for (const file of new Set([`dr_${asset}.ogg`, `dr_${asset}.wav`, wav])) {
    try {
      const response = await fetch(`${SOUND_BASE_URL}/${file}`);
      if (response.ok) return await ctx.decodeAudioData(await response.arrayBuffer());
    } catch {
      // Try the next format after a network or decoder failure.
    }
  }
  return null;
}

/** Share in-flight loads across aliases and retry when all formats fail. */
function loadFamilyBuffer(ctx: AudioContext, family: SoundFamily): Promise<AudioBuffer | null> {
  const asset = SOUND_PALETTE[family];
  let ctxCache = bufferCache.get(ctx);
  if (!ctxCache) {
    ctxCache = new Map();
    bufferCache.set(ctx, ctxCache);
  }
  let p = ctxCache.get(asset);
  if (!p) {
    const cache = ctxCache;
    p = decodeAsset(ctx, asset).then((buffer) => {
      if (!buffer) cache.delete(asset);
      return buffer;
    });
    cache.set(asset, p);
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
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(getOutputChain(ctx));
  audioState.activeSources.add(src);
  src.onended = () => {
    audioState.activeSources.delete(src);
    try {
      src.disconnect();
    } catch {
      // already disconnected
    }
  };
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
  const buffer = await loadFamilyBuffer(ctx, family);
  if (!buffer || gen !== audioState.alertPlayGeneration) return 0;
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

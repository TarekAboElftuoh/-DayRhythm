import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nativeRingPrefs } from '../../app/alertAudioPolicy';
import { audioState, getCtx, stopAlertSound, stopContinuousAlert } from './state';
import { planRings, playFamilyBurst, playTaskSignature } from './tones';

const CLIP_MS = 1000;
let started: { stopped: boolean }[] = [];
let holdDecode: Promise<void> | null = null;

const node = () => {
  const param = () => ({ value: 0 });
  return {
    gain: param(), connect: () => {},
  };
};

class FakeCtx {
  state = 'running';
  currentTime = 0;
  sampleRate = 10;
  destination = {};
  createGain = node;
  createWaveShaper = node;
  decodeAudioData = async (buffer: ArrayBuffer) => {
    await holdDecode;
    if (buffer.byteLength === 1) throw new Error('Unsupported audio format');
    return { duration: CLIP_MS / 1000 };
  };
  createBufferSource = () => {
    const src = {
      stopped: false, buffer: null, onended: null, connect: () => {},
      start: () => { started.push(src); },
      stop: () => { src.stopped = true; },
    };
    return src;
  };
}

const flush = () => vi.advanceTimersByTimeAsync(0);
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('AudioContext', FakeCtx);
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
  started = [];
  holdDecode = null;
});

afterEach(() => {
  stopContinuousAlert();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('planRings', () => {
  it('spaces repeats by clip length + pause', () => {
    expect(planRings(3, 2, 1000).offsetsMs).toEqual([3000, 6000]);
  });
  it('clamps pause to 1-6 s in 0.5 steps, default 2', () => {
    expect(planRings(1, undefined, 1000).gapMs).toBe(3000);
    expect(planRings(1, 0, 1000).gapMs).toBe(2000);
    expect(planRings(1, 99, 1000).gapMs).toBe(7000);
    expect(planRings(1, 2.3, 1000).gapMs).toBe(3500);
  });
  it('caps at 4 rings, falls back when the clip did not load', () => {
    expect(planRings(4, 1, 1000).offsetsMs).toHaveLength(3);
    expect(planRings(10 as 4, 1, 1000).offsetsMs).toHaveLength(3);
    expect(planRings(1, 1, 0).gapMs).toBe(2200);
  });
});

describe('repeat scheduling and cancellation', () => {
  const ring = (repeatCount: 1 | 3 | 'continuous') =>
    playTaskSignature('prayer', { repeatCount, ringPauseSeconds: 2 });

  it('rings exactly repeatCount times with the configured gap', async () => {
    ring(3);
    await flush();
    expect(started).toHaveLength(1);
    await advance(2999);
    expect(started).toHaveLength(1);
    await advance(1);
    expect(started).toHaveLength(2);
    await advance(20_000);
    expect(started).toHaveLength(3);
  });

  it('dismiss clears pending repeats and cuts the sounding clip', async () => {
    ring(3);
    await flush();
    const gen = audioState.alertPlayGeneration;
    stopContinuousAlert();
    expect(started[0].stopped).toBe(true);
    expect(audioState.activeRepeatTimers).toEqual([]);
    expect(audioState.alertPlayGeneration).toBe(gen + 1);
    await advance(20_000);
    expect(started).toHaveLength(1);
  });

  it('a superseding alert leaves only its own ring audible', async () => {
    ring(3);
    await flush();
    ring(1);
    await flush();
    await advance(20_000);
    expect(started).toHaveLength(2);
    expect(started[0].stopped).toBe(true);
    expect(started[1].stopped).toBe(false);
  });

  it('closing a card stops only its own audio and pending repeats', async () => {
    playTaskSignature('prayer', { repeatCount: 3, alertId: 'current' });
    await flush();
    stopAlertSound('superseded');
    expect(started[0].stopped).toBe(false);
    stopAlertSound('current');
    expect(started[0].stopped).toBe(true);
    await advance(20_000);
    expect(started).toHaveLength(1);
  });

  it('a muted alert still silences the previous one', async () => {
    ring(3);
    await flush();
    playTaskSignature('general', { soundKey: 'none' });
    await advance(20_000);
    expect(started).toHaveLength(1);
    expect(started[0].stopped).toBe(true);
  });

  it('continuous stops on dismiss', async () => {
    ring('continuous');
    await flush();
    await advance(6000);
    expect(started).toHaveLength(3);
    stopContinuousAlert();
    await advance(60_000);
    expect(started).toHaveLength(3);
  });

  it('dismiss during a slow first decode never plays', async () => {
    let release!: () => void;
    holdDecode = new Promise<void>((r) => { release = r; });
    playTaskSignature('water', { repeatCount: 3 });
    await flush();
    stopContinuousAlert();
    release();
    await advance(20_000);
    expect(started).toHaveLength(0);
  });
});

it('shares the canonical load across aliases and falls back after an OGG decode failure', async () => {
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith('/dr_sunlight.wav')) return { ok: false };
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(url.endsWith('.ogg') ? 1 : 0) };
  });
  vi.stubGlobal('fetch', fetch);
  const ctx = getCtx();
  if (!ctx) throw new Error('Expected an audio context');
  await expect(Promise.all([playFamilyBurst(ctx, 'noon_sun'), playFamilyBurst(ctx, 'general')]))
    .resolves.toEqual([CLIP_MS, CLIP_MS]);
  expect(fetch.mock.calls).toEqual([
    ['/sounds/dr_sunlight.ogg'], ['/sounds/dr_sunlight.wav'], ['/sounds/dr_general.wav'],
  ]);
});

describe('nativeRingPrefs', () => {
  it('covers every category and native alarm kind; 0 = continuous', () => {
    const prefs = new Map(nativeRingPrefs({
      prayer: 4, water: 2, medication: 2, focus_work: 2, pomodoro: 2, walk_health: 2,
      sleep_suhoor: 'continuous', meeting_event: 3, general: 1,
    }));
    expect(prefs.get('prayer')).toBe(4);
    expect(prefs.get('sleep_suhoor')).toBe(0);
    expect(prefs.get('event')).toBe(3);
    expect(prefs.get('task')).toBe(1);
    expect(prefs.get('habit')).toBe(1);
    expect(prefs.get('calendar')).toBe(0); // wake-up and Suhoor
    expect(prefs.size).toBe(13);
  });
});

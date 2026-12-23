import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useClipRecorder, type RecorderPhase } from './useClipRecorder';

type Cleanup = () => void;
const harness = vi.hoisted(() => ({
  states: [] as unknown[],
  refs: [] as Array<{ current: unknown }>,
  cleanups: [] as Cleanup[],
  stateIdx: 0,
  refIdx: 0,
  reset() {
    this.states = [];
    this.refs = [];
    this.cleanups = [];
    this.stateIdx = 0;
    this.refIdx = 0;
  },
  beginRender() {
    this.stateIdx = 0;
    this.refIdx = 0;
  },
}));

vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const i = harness.stateIdx++;
    if (!(i in harness.states)) harness.states[i] = initial;
    const set = (next: unknown) => {
      harness.states[i] = typeof next === 'function' ? (next as (prev: unknown) => unknown)(harness.states[i]) : next;
    };
    return [harness.states[i], set];
  },
  useRef: (initial: unknown) => {
    const i = harness.refIdx++;
    if (!harness.refs[i]) harness.refs[i] = { current: initial };
    return harness.refs[i];
  },
  useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  useEffect: (effect: () => void | Cleanup) => {
    const cleanup = effect();
    if (typeof cleanup === 'function') harness.cleanups.push(cleanup);
  },
}));

class FakeMediaRecorder {
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((ev: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = 'recording';
  }
  stop() {
    if (this.state !== 'recording') return;
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3, 4])]) });
    this.onstop?.();
  }
}

describe('useClipRecorder interruption guard', () => {
  let docListeners: Map<string, Set<() => void>>;
  let winListeners: Map<string, Set<() => void>>;
  let visibilityState: 'visible' | 'hidden';
  let trackStop: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    harness.reset();
    docListeners = new Map();
    winListeners = new Map();
    visibilityState = 'visible';
    trackStop = vi.fn();

    vi.stubGlobal('document', {
      get visibilityState() { return visibilityState; },
      addEventListener: (ev: string, fn: () => void) => {
        if (!docListeners.has(ev)) docListeners.set(ev, new Set());
        docListeners.get(ev)!.add(fn);
      },
      removeEventListener: (ev: string, fn: () => void) => {
        docListeners.get(ev)?.delete(fn);
      },
    });
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      addEventListener: (ev: string, fn: () => void) => {
        if (!winListeners.has(ev)) winListeners.set(ev, new Set());
        winListeners.get(ev)!.add(fn);
      },
      removeEventListener: (ev: string, fn: () => void) => {
        winListeners.get(ev)?.delete(fn);
      },
    });
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: trackStop }] })),
      },
    });
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal('OfflineAudioContext', class {
      async decodeAudioData() {
        return {
          numberOfChannels: 1,
          sampleRate: 16000,
          getChannelData: () => new Float32Array([0.1, 0.2, 0.3]),
        };
      }
    });
  });

  afterEach(() => {
    harness.cleanups.forEach((fn) => fn());
    vi.unstubAllGlobals();
  });

  const phase = () => harness.states[0] as RecorderPhase;
  const errorText = () => harness.states[1] as string;
  const flush = () => new Promise((resolve) => setTimeout(resolve, 10));

  it('aborts and discards mid-recording on visibilitychange hidden without calling onTake', async () => {
    const onTake = vi.fn(async () => undefined);
    harness.beginRender();
    const rec = useClipRecorder(true, onTake);
    await rec.start();
    expect(phase()).toBe('recording');

    visibilityState = 'hidden';
    docListeners.get('visibilitychange')?.forEach((fn) => fn());
    await flush();

    expect(onTake).not.toHaveBeenCalled();
    expect(trackStop).toHaveBeenCalled();
    expect(phase()).toBe('idle');
    expect(errorText()).toContain('اتلغى التسجيل');
  });

  it('aborts and discards mid-recording on pagehide without calling onTake', async () => {
    const onTake = vi.fn(async () => undefined);
    harness.beginRender();
    const rec = useClipRecorder(true, onTake);
    await rec.start();
    expect(phase()).toBe('recording');

    winListeners.get('pagehide')?.forEach((fn) => fn());
    await flush();

    expect(onTake).not.toHaveBeenCalled();
    expect(trackStop).toHaveBeenCalled();
    expect(phase()).toBe('idle');
    expect(errorText()).toContain('اتلغى التسجيل');
  });

  it('aborts silently on unmount while recording without overwriting saved clip', async () => {
    const onTake = vi.fn(async () => undefined);
    harness.beginRender();
    const rec = useClipRecorder(true, onTake);
    await rec.start();
    expect(phase()).toBe('recording');

    harness.cleanups.forEach((fn) => fn());
    await flush();

    expect(onTake).not.toHaveBeenCalled();
    expect(trackStop).toHaveBeenCalled();
    expect(phase()).toBe('idle');
  });

  it('does not show an interruption note when leaving the app while idle', () => {
    const onTake = vi.fn(async () => undefined);
    harness.beginRender();
    useClipRecorder(true, onTake);
    visibilityState = 'hidden';
    docListeners.get('visibilitychange')?.forEach((fn) => fn());
    expect(errorText()).toBe('');
  });

  it('completes normally and calls onTake when user stops recording explicitly', async () => {
    const onTake = vi.fn(async () => undefined);
    harness.beginRender();
    const rec = useClipRecorder(true, onTake);
    await rec.start();
    rec.stop();
    await flush();

    expect(onTake).toHaveBeenCalledTimes(1);
    expect(phase()).toBe('idle');
    expect(errorText()).toBe('');
  });
});

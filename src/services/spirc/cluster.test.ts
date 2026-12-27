import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isStaleRemoteTs } from '../../app/applyRemote';
import { connectSpircCluster, SPIRC_MAX_BACKOFF_MS, SPIRC_PONG_TIMEOUT_MS } from './cluster';

class MockWs {
  static OPEN = 1;
  static CONNECTING = 0;
  static instances: MockWs[] = [];
  readyState = 0;
  binaryType = '';
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: unknown = null;
  onerror: unknown = null;
  constructor(public url: string) {
    MockWs.instances.push(this);
  }
  send() {}
  close() {
    const f = this.onclose;
    this.readyState = 3;
    f?.();
  }
}

const listeners: Record<string, Array<() => void>> = {};
const add = (t: string, f: () => void) => {
  (listeners[t] ||= []).push(f);
};
const remove = (t: string, f: () => void) => {
  listeners[t] = (listeners[t] || []).filter((x) => x !== f);
};
const last = () => MockWs.instances[MockWs.instances.length - 1];

describe('B0: stale Firestore snapshot skip', () => {
  it('skips equal/older timestamps, applies newer, never skips when unknown', () => {
    expect(isStaleRemoteTs(100, 100)).toBe(true);
    expect(isStaleRemoteTs(99, 100)).toBe(true);
    expect(isStaleRemoteTs(101, 100)).toBe(false);
    expect(isStaleRemoteTs(undefined, 100)).toBe(false);
    expect(isStaleRemoteTs(100, 0)).toBe(false);
  });
});

describe('B0: spirc cluster reconnect', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockWs.instances = [];
    for (const k of Object.keys(listeners)) delete listeners[k];
    vi.stubGlobal('WebSocket', MockWs);
    vi.stubGlobal('window', {
      setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a),
      clearTimeout: (id: number) => clearTimeout(id),
      setInterval: (...a: Parameters<typeof setInterval>) => setInterval(...a),
      clearInterval: (id: number) => clearInterval(id),
      addEventListener: add,
      removeEventListener: remove,
    });
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: add, removeEventListener: remove });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('uses 5s pong timeout and 10s backoff cap', () => {
    expect(SPIRC_PONG_TIMEOUT_MS).toBe(5000);
    expect(SPIRC_MAX_BACKOFF_MS).toBe(10000);
  });

  it('never waits longer than 10s between reconnects', () => {
    const h = connectSpircCluster('https://w.test', 'uid', 'c1', () => {});
    for (let i = 0; i < 8; i++) {
      last().close();
      vi.advanceTimersByTime(SPIRC_MAX_BACKOFF_MS);
    }
    const n = MockWs.instances.length;
    last().close();
    vi.advanceTimersByTime(SPIRC_MAX_BACKOFF_MS);
    expect(MockWs.instances.length).toBe(n + 1);
    h.close();
  });

  it('online event reconnects immediately and cleanup removes listeners', () => {
    const h = connectSpircCluster('https://w.test', 'uid', 'c1', () => {});
    last().close(); // retry timer pending
    const n = MockWs.instances.length;
    listeners['online'].forEach((f) => f());
    expect(MockWs.instances.length).toBe(n + 1);
    h.close();
    expect(listeners['online']).toEqual([]);
    expect(listeners['visibilitychange']).toEqual([]);
  });

  it('visibilitychange(visible) reconnects a dead socket', () => {
    const h = connectSpircCluster('https://w.test', 'uid', 'c1', () => {});
    MockWs.instances[0].close();
    const n = MockWs.instances.length;
    listeners['visibilitychange'].forEach((f) => f());
    expect(MockWs.instances.length).toBe(n + 1);
    h.close();
  });
});

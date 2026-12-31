import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPersistQueue } from './persistQueue';

describe('persistQueue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('coalesces rapid patches into ONE write 500ms after the last change', async () => {
    const write = vi.fn().mockResolvedValue(true);
    const q = createPersistQueue<Record<string, unknown>>({ write });
    q.enqueue({ a: 1 });
    await vi.advanceTimersByTimeAsync(400);
    q.enqueue({ b: 2 });
    await vi.advanceTimersByTimeAsync(400);
    expect(write).not.toHaveBeenCalled(); // debounce restarted by the 2nd enqueue
    q.enqueue({ a: 3 });
    await vi.advanceTimersByTimeAsync(500);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith({ a: 3, b: 2 });
    expect(q.hasPending()).toBe(false);
  });

  it('flush() sends immediately and cancels the timer', async () => {
    const write = vi.fn().mockResolvedValue(true);
    const q = createPersistQueue<Record<string, unknown>>({ write });
    q.enqueue({ x: 1 });
    await q.flush();
    await vi.advanceTimersByTimeAsync(2000);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('failed batch is re-merged under newer patches and retried', async () => {
    const write = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const q = createPersistQueue<Record<string, unknown>>({ write });
    q.enqueue({ a: 1, b: 1 });
    await vi.advanceTimersByTimeAsync(500);
    q.enqueue({ b: 2 });
    await vi.advanceTimersByTimeAsync(500);
    expect(write).toHaveBeenLastCalledWith({ a: 1, b: 2 });
    expect(write.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('caps retries with bounded backoff and settles waiting callers as false', async () => {
    const write = vi.fn().mockResolvedValue(false);
    const q = createPersistQueue<Record<string, unknown>>({ write, delayMs: 500, maxRetries: 3, maxBackoffMs: 2500 });
    const p = q.enqueue({ a: 1 });
    // Initial (500) + retry 1 (1000) + retry 2 (2000) + retry 3 (capped 2500) = 6000ms total.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(write).toHaveBeenCalledTimes(4);
    await expect(p).resolves.toBe(false);
    // No infinite loop after cap is reached.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(write).toHaveBeenCalledTimes(4);
  });

  it('dispose() settles pending callers instead of hanging, and a new enqueue resets retries', async () => {
    const write = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const q = createPersistQueue<Record<string, unknown>>({ write, delayMs: 500, maxRetries: 0 });
    const failed = q.enqueue({ a: 1 });
    await vi.advanceTimersByTimeAsync(500);
    await expect(failed).resolves.toBe(false);

    const recovered = q.enqueue({ b: 2 });
    await vi.advanceTimersByTimeAsync(500);
    await expect(recovered).resolves.toBe(true);

    const disposed = q.enqueue({ c: 3 });
    q.dispose();
    await expect(disposed).resolves.toBe(false);
  });

  it('APP-9: bounds hanging offline writes, preserves newer patches, and settles callers without stalling', async () => {
    let call = 0;
    const write = vi.fn().mockImplementation(() => {
      call += 1;
      if (call === 1) return new Promise<boolean>(() => {}); // simulates offline Firestore hang
      return Promise.resolve(true);
    });
    const q = createPersistQueue<Record<string, unknown>>({
      write,
      delayMs: 100,
      writeTimeoutMs: 500,
      maxRetries: 2,
      maxBackoffMs: 400,
    });

    const first = q.enqueue({ a: 1, b: 1 });
    await vi.advanceTimersByTimeAsync(100); // first flush starts and hangs
    expect(write).toHaveBeenCalledTimes(1);

    const second = q.enqueue({ b: 2 }); // arrives while first write is hung
    await vi.advanceTimersByTimeAsync(500); // writeTimeoutMs expires -> fails & merges under newer patch
    await vi.advanceTimersByTimeAsync(300); // retry runs with merged payload and succeeds

    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith({ a: 1, b: 2 });
    expect(q.hasPending()).toBe(false);
  });

  it('APP-9: settles callers as false when every attempt hangs, and dispose() cancels in-flight hang immediately', async () => {
    const hanging = vi.fn(() => new Promise<boolean>(() => {}));
    const q = createPersistQueue<Record<string, unknown>>({
      write: hanging,
      delayMs: 100,
      writeTimeoutMs: 400,
      maxRetries: 1,
      maxBackoffMs: 400,
    });

    const p = q.enqueue({ x: 1 });
    // initial delay 100 + timeout 400 + retry backoff 200 + timeout 400 = 1100ms
    await vi.advanceTimersByTimeAsync(1200);
    await expect(p).resolves.toBe(false);
    expect(hanging).toHaveBeenCalledTimes(2);

    const q2 = createPersistQueue<Record<string, unknown>>({ write: hanging, delayMs: 50, writeTimeoutMs: 10_000 });
    const p2 = q2.enqueue({ y: 2 });
    await vi.advanceTimersByTimeAsync(50);
    q2.dispose();
    await expect(p2).resolves.toBe(false);
  });

  it('stays silent through transient failures, then reports exhaustion once and the recovery', async () => {
    let ok = false;
    const onStatus = vi.fn();
    const write = vi.fn(async () => ok);
    const q = createPersistQueue<Record<string, unknown>>({ write, delayMs: 100, maxBackoffMs: 100, onStatus });
    void q.enqueue({ a: 1 });
    await vi.advanceTimersByTimeAsync(800); // eight failed writes
    expect(write).toHaveBeenCalledTimes(8);
    expect(onStatus).not.toHaveBeenCalled();
    // New edits reset the backoff budget but not the failure count.
    void q.enqueue({ b: 2 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onStatus).toHaveBeenCalledTimes(1);
    expect(onStatus.mock.calls[0][0]).toMatchObject({ exhausted: true, lastConfirmedSavedAt: null });
    ok = true;
    await q.flush();
    expect(onStatus).toHaveBeenCalledTimes(2);
    expect(q.status()).toMatchObject({ exhausted: false, consecutiveFailures: 0 });
    expect(q.status().lastConfirmedSavedAt).toBeGreaterThan(0);
  });

  it('retries a pending batch when the app becomes visible again', async () => {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('document', doc);
    const write = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const q = createPersistQueue<Record<string, unknown>>({ write, maxRetries: 0 });
    void q.enqueue({ a: 1 });
    await vi.advanceTimersByTimeAsync(500);
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(write).toHaveBeenCalledTimes(2);
    expect(q.hasPending()).toBe(false);
    q.dispose();
    vi.unstubAllGlobals();
  });
});

describe('persistQueue maximum wait (audit P2-6)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** An edit every 400 ms never leaves the 500 ms quiet window. */
  async function editFor(q: ReturnType<typeof createPersistQueue<Record<string, unknown>>>, ms: number) {
    for (let t = 0; t < ms; t += 400) {
      void q.enqueue({ a: t });
      await vi.advanceTimersByTimeAsync(400);
    }
  }

  it('saves about every 3 seconds while the edits never stop', async () => {
    const write = vi.fn().mockResolvedValue(true);
    const q = createPersistQueue<Record<string, unknown>>({ write });
    await editFor(q, 3_200);
    expect(write).toHaveBeenCalledTimes(1);
    await editFor(q, 36_800);
    expect(write.mock.calls.length).toBeGreaterThanOrEqual(11);
    expect(write.mock.calls.length).toBeLessThanOrEqual(14);
  });

  it('does not write on every edit once a write has failed', async () => {
    const write = vi.fn().mockResolvedValue(false);
    const q = createPersistQueue<Record<string, unknown>>({ write });
    await editFor(q, 40_000);
    expect(write.mock.calls.length).toBeGreaterThan(0);
    expect(write.mock.calls.length).toBeLessThanOrEqual(14);
    q.dispose();
  });
});

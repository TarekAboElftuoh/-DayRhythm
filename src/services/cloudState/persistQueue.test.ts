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
});

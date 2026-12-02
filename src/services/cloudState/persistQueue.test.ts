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
});

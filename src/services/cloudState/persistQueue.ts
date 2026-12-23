/**
 * Background Firestore persistence queue.
 * Coalesces pending patches and flushes them ONE write per quiet window (default 500ms after the last change).
 * Live propagation is Spirc's job; Firestore is only the cold-start / offline catch-up store.
 */

export const PERSIST_FLUSH_DELAY_MS = 500;
export const PERSIST_MAX_RETRIES = 5;
export const PERSIST_MAX_BACKOFF_MS = 30_000;
export const PERSIST_WRITE_TIMEOUT_MS = 10_000;

export interface PersistQueue<T extends object> {
  /** Merge a patch into the pending batch and restart the quiet-window timer. */
  enqueue: (patch: T) => Promise<boolean>;
  /** Flush now (visibility hidden, pagehide, uid change, urgent patches). Resolves true if nothing failed. */
  flush: () => Promise<boolean>;
  hasPending: () => boolean;
  /** Drop the timer; pending patch stays so a later flush can still send it. */
  dispose: () => void;
}

export interface PersistQueueOptions<T extends object> {
  write: (merged: T) => Promise<boolean | void>;
  /** later wins; default is a shallow spread. */
  merge?: (base: T, incoming: T) => T;
  delayMs?: number;
  maxRetries?: number;
  maxBackoffMs?: number;
  writeTimeoutMs?: number;
}

export function createPersistQueue<T extends object>(opts: PersistQueueOptions<T>): PersistQueue<T> {
  const delayMs = opts.delayMs ?? PERSIST_FLUSH_DELAY_MS;
  const maxRetries = Math.max(0, opts.maxRetries ?? PERSIST_MAX_RETRIES);
  const maxBackoffMs = Math.max(delayMs, opts.maxBackoffMs ?? PERSIST_MAX_BACKOFF_MS);
  const writeTimeoutMs = Math.max(1, opts.writeTimeoutMs ?? PERSIST_WRITE_TIMEOUT_MS);
  const merge = opts.merge ?? ((base: T, incoming: T) => ({ ...base, ...incoming }));
  let pending: T | null = null;
  let acknowledgements: Array<(saved: boolean) => void> = [];
  let inFlight: Promise<boolean> | null = null;
  let cancelInFlight: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let consecutiveFailures = 0;
  let disposedCycle = 0;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const settleAcknowledgements = (list: Array<(saved: boolean) => void>, saved: boolean) => {
    list.forEach((acknowledge) => acknowledge(saved));
  };

  const flush = async (): Promise<boolean> => {
    clearTimer();
    if (inFlight) {
      const saved = await inFlight;
      return saved && pending ? flush() : saved;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    const batch = pending;
    if (!batch) return true;
    pending = null;
    const batchAcknowledgements = acknowledgements;
    acknowledgements = [];
    const cycle = disposedCycle;
    inFlight = new Promise<boolean>((resolve) => {
      let settled = false;
      let writeTimer: ReturnType<typeof setTimeout> | null = null;
      const finish = (saved: boolean) => {
        if (settled) return;
        settled = true;
        if (writeTimer !== null) {
          clearTimeout(writeTimer);
          writeTimer = null;
        }
        if (cancelInFlight === abort) cancelInFlight = null;
        resolve(saved);
      };
      const abort = () => finish(false);
      cancelInFlight = abort;
      writeTimer = setTimeout(abort, writeTimeoutMs);
      Promise.resolve()
        .then(() => opts.write(batch))
        .then(
          (saved) => finish(saved !== false),
          () => finish(false)
        );
    });
    const ok = await inFlight;
    inFlight = null;
    if (ok) {
      consecutiveFailures = 0;
      settleAcknowledgements(batchAcknowledgements, true);
      return true;
    }
    // Failed or timed-out batch goes UNDER anything queued while the write was in flight (newer wins).
    pending = pending ? merge(batch, pending) : batch;
    if (cycle !== disposedCycle) {
      settleAcknowledgements(batchAcknowledgements, false);
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      acknowledgements = [...batchAcknowledgements, ...acknowledgements];
      return false;
    }
    consecutiveFailures += 1;
    if (consecutiveFailures <= maxRetries) {
      acknowledgements = [...batchAcknowledgements, ...acknowledgements];
      const backoffMs = Math.min(maxBackoffMs, delayMs * 2 ** consecutiveFailures);
      if (timer === null) timer = setTimeout(() => void flush(), backoffMs);
    } else {
      const waiting = [...batchAcknowledgements, ...acknowledgements];
      acknowledgements = [];
      settleAcknowledgements(waiting, false);
    }
    return false;
  };

  const onOnline = () => {
    if (!pending) return;
    consecutiveFailures = 0;
    void flush();
  };
  if (typeof window !== 'undefined') window.addEventListener('online', onOnline);

  return {
    enqueue: (patch) => {
      pending = pending ? merge(pending, patch) : { ...patch };
      consecutiveFailures = 0;
      clearTimer();
      timer = setTimeout(() => void flush(), delayMs);
      return new Promise((resolve) => acknowledgements.push(resolve));
    },
    flush,
    hasPending: () => pending !== null,
    dispose: () => {
      disposedCycle += 1;
      clearTimer();
      if (typeof window !== 'undefined') window.removeEventListener('online', onOnline);
      cancelInFlight?.();
      const waiting = acknowledgements;
      acknowledgements = [];
      settleAcknowledgements(waiting, false);
    },
  };
}

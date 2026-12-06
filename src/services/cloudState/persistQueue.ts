/**
 * Background Firestore persistence queue.
 * Coalesces pending patches and flushes them ONE write per quiet window (default 500ms after the last change).
 * Live propagation is Spirc's job; Firestore is only the cold-start / offline catch-up store.
 */

export const PERSIST_FLUSH_DELAY_MS = 500;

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
}

export function createPersistQueue<T extends object>(opts: PersistQueueOptions<T>): PersistQueue<T> {
  const delayMs = opts.delayMs ?? PERSIST_FLUSH_DELAY_MS;
  const merge = opts.merge ?? ((base: T, incoming: T) => ({ ...base, ...incoming }));
  let pending: T | null = null;
  let acknowledgements: Array<(saved: boolean) => void> = [];
  let inFlight: Promise<boolean> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const flush = async (): Promise<boolean> => {
    clearTimer();
    if (inFlight) {
      const saved = await inFlight;
      return saved && pending ? flush() : saved;
    }
    const batch = pending;
    if (!batch) return true;
    pending = null;
    const batchAcknowledgements = acknowledgements;
    acknowledgements = [];
    inFlight = Promise.resolve().then(() => opts.write(batch)).then((saved) => saved !== false, () => false);
    const ok = await inFlight;
    inFlight = null;
    if (!ok) {
      // Failed batch goes UNDER anything queued while the write was in flight (newer wins).
      pending = pending ? merge(batch, pending) : batch;
      acknowledgements = [...batchAcknowledgements, ...acknowledgements];
      if (timer === null) timer = setTimeout(() => void flush(), delayMs * 4);
    }
    if (ok) batchAcknowledgements.forEach((acknowledge) => acknowledge(true));
    return ok;
  };

  return {
    enqueue: (patch) => {
      pending = pending ? merge(pending, patch) : { ...patch };
      clearTimer();
      timer = setTimeout(() => void flush(), delayMs);
      return new Promise((resolve) => acknowledgements.push(resolve));
    },
    flush,
    hasPending: () => pending !== null,
    dispose: clearTimer,
  };
}

/**
 * Background Firestore persistence queue.
 * Coalesces pending patches and flushes them ONE write per quiet window (default 500ms after the last change),
 * and no later than 3s after the first unsent one when the changes never stop.
 * Live propagation is Spirc's job; Firestore is only the cold-start / offline catch-up store.
 */

export const PERSIST_FLUSH_DELAY_MS = 500;
export const PERSIST_MAX_WAIT_MS = 3_000;
export const PERSIST_MAX_RETRIES = 8;
export const PERSIST_MAX_BACKOFF_MS = 30_000;
export const PERSIST_WRITE_TIMEOUT_MS = 10_000;

export interface PersistStatus {
  lastConfirmedSavedAt: number | null;
  /** Failed writes since the last confirmed one. New edits and reconnects do not reset it. */
  consecutiveFailures: number;
  /** True once the silent retries are used up; false again after a confirmed save. */
  exhausted: boolean;
}

export interface PersistQueue<T extends object> {
  /** Merge a patch into the pending batch and restart the quiet-window timer. */
  enqueue: (patch: T) => Promise<boolean>;
  /** Flush now (visibility hidden, pagehide, uid change, urgent patches). Resolves true if nothing failed. */
  flush: () => Promise<boolean>;
  hasPending: () => boolean;
  status: () => PersistStatus;
  /** Drop the timer; pending patch stays so a later flush can still send it. */
  dispose: () => void;
}

export interface PersistQueueOptions<T extends object> {
  write: (merged: T) => Promise<boolean | void>;
  /** later wins; default is a shallow spread. */
  merge?: (base: T, incoming: T) => T;
  delayMs?: number;
  /** Longest a run of edits may postpone the write. */
  maxWaitMs?: number;
  /** Every batch that reached the server, also after its callers were told it failed. */
  onSaved?: (batch: T) => void;
  maxRetries?: number;
  maxBackoffMs?: number;
  writeTimeoutMs?: number;
  /** Called only when `exhausted` flips; transient failures stay silent. */
  onStatus?: (status: PersistStatus) => void;
}

export function createPersistQueue<T extends object>(opts: PersistQueueOptions<T>): PersistQueue<T> {
  const delayMs = opts.delayMs ?? PERSIST_FLUSH_DELAY_MS;
  const maxWaitMs = opts.maxWaitMs ?? PERSIST_MAX_WAIT_MS;
  const maxRetries = Math.max(0, opts.maxRetries ?? PERSIST_MAX_RETRIES);
  const maxBackoffMs = Math.max(delayMs, opts.maxBackoffMs ?? PERSIST_MAX_BACKOFF_MS);
  const writeTimeoutMs = Math.max(1, opts.writeTimeoutMs ?? PERSIST_WRITE_TIMEOUT_MS);
  const merge = opts.merge ?? ((base: T, incoming: T) => ({ ...base, ...incoming }));
  let pending: T | null = null;
  let acknowledgements: Array<(saved: boolean) => void> = [];
  let inFlight: Promise<boolean> | null = null;
  let cancelInFlight: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waitingSince: number | null = null; // first edit not yet handed to a write
  let attempts = 0; // backoff budget for the current round
  let consecutiveFailures = 0;
  let lastConfirmedSavedAt: number | null = null;
  let exhausted = false;
  let disposedCycle = 0;

  const status = (): PersistStatus => ({ lastConfirmedSavedAt, consecutiveFailures, exhausted });
  const report = () => {
    if (consecutiveFailures > maxRetries === exhausted) return;
    exhausted = !exhausted;
    opts.onStatus?.(status());
  };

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
    waitingSince = null;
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
      attempts = 0;
      consecutiveFailures = 0;
      lastConfirmedSavedAt = Date.now();
      report();
      try { opts.onSaved?.(batch); } catch (err) { console.warn('[CloudSync] save listener failed:', err); }
      settleAcknowledgements(batchAcknowledgements, true);
      return true;
    }
    // Failed or timed-out batch goes UNDER anything queued while the write was in flight (newer wins).
    pending = pending ? merge(batch, pending) : batch;
    waitingSince = null; // an old deadline would turn every later edit into an instant write
    if (cycle !== disposedCycle) {
      settleAcknowledgements(batchAcknowledgements, false);
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      acknowledgements = [...batchAcknowledgements, ...acknowledgements];
      return false;
    }
    attempts += 1;
    consecutiveFailures += 1;
    report();
    if (attempts <= maxRetries) {
      acknowledgements = [...batchAcknowledgements, ...acknowledgements];
      const backoffMs = Math.min(maxBackoffMs, delayMs * 2 ** attempts);
      if (timer === null) timer = setTimeout(() => void flush(), backoffMs);
    } else {
      const waiting = [...batchAcknowledgements, ...acknowledgements];
      acknowledgements = [];
      settleAcknowledgements(waiting, false);
    }
    return false;
  };

  // Reconnect or return to the app: try again with a fresh budget.
  const onResume = () => {
    if (!pending) return;
    attempts = 0;
    void flush();
  };
  const onVisible = () => { if (document.visibilityState === 'visible') onResume(); };
  if (typeof window !== 'undefined') window.addEventListener('online', onResume);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);

  return {
    enqueue: (patch) => {
      pending = pending ? merge(pending, patch) : { ...patch };
      attempts = 0;
      clearTimer();
      waitingSince ??= Date.now();
      timer = setTimeout(() => void flush(), Math.max(0, Math.min(delayMs, waitingSince + maxWaitMs - Date.now())));
      return new Promise((resolve) => acknowledgements.push(resolve));
    },
    flush,
    hasPending: () => pending !== null,
    status,
    dispose: () => {
      disposedCycle += 1;
      clearTimer();
      if (typeof window !== 'undefined') window.removeEventListener('online', onResume);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      cancelInFlight?.();
      const waiting = acknowledgements;
      acknowledgements = [];
      settleAcknowledgements(waiting, false);
    },
  };
}

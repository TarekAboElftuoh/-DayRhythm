/** Persist on explicit setter calls only (AGENTS.md #5): mount and re-render never write. */
import { keepCorruptCopy } from './corruptCopy';

type Update<T> = T | ((prev: T) => T);

const RETRY_DELAYS_MS = [250, 1000, 4000];
const retries = new Map<string, ReturnType<typeof setTimeout>>();
const failedKeys = new Set<string>();
const failureListeners = new Set<(keys: string[]) => void>();

/** Keys whose last write still failed after every retry (quota, private mode). No UI of its own. */
export const getStorageWriteFailures = (): string[] => [...failedKeys];

export function onStorageWriteFailure(listener: (keys: string[]) => void): () => void {
  failureListeners.add(listener);
  return () => { failureListeners.delete(listener); };
}

function markFailed(key: string, failed: boolean): void {
  if (failedKeys.has(key) === failed) return;
  if (failed) failedKeys.add(key);
  else failedKeys.delete(key);
  failureListeners.forEach((listener) => listener(getStorageWriteFailures()));
}

function readRaw(key: string): string | null | undefined {
  try {
    return localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

function attemptWrite(key: string, raw: string, attempt: number): void {
  try {
    if (localStorage.getItem(key) !== raw) {
      keepCorruptCopy(key);
      localStorage.setItem(key, raw);
    }
    markFailed(key, false);
  } catch {
    if (attempt >= RETRY_DELAYS_MS.length) {
      markFailed(key, true);
      return;
    }
    const before = readRaw(key);
    retries.set(key, setTimeout(() => {
      retries.delete(key);
      // Others write these keys directly: a changed value is newer than ours.
      if (readRaw(key) === before) attemptWrite(key, raw, attempt + 1);
      else markFailed(key, false);
    }, RETRY_DELAYS_MS[attempt]));
  }
}

/** Write only when the stored string differs. A failed write retries quietly; a newer one replaces it. */
export function writeStorage(key: string, raw: string): void {
  clearTimeout(retries.get(key));
  retries.delete(key);
  attemptWrite(key, raw, 0);
}

export const saveJson = (key: string) => (value: unknown): void => writeStorage(key, JSON.stringify(value));
export const saveFlag = (key: string) => (value: boolean): void => writeStorage(key, value ? '1' : '0');

/**
 * Updates state with a pure `reduce`, then runs `effect` outside the updater, once per call even when
 * React re-runs it. Runs at once when React evaluates eagerly, else right after the deferred updater.
 */
export function applyThenRun<T>(
  set: (update: (prev: T) => T) => void,
  reduce: (prev: T) => T,
  effect: (next: T, prev: T) => void,
): Promise<void> {
  return new Promise((resolve) => {
    let latest: { next: T; prev: T } | null = null;
    let inCall = true;
    let queued = false;
    const flush = () => {
      queued = false;
      if (!latest) return;
      const { next, prev } = latest;
      latest = null;
      effect(next, prev);
      resolve();
    };
    set((prev) => {
      const next = reduce(prev);
      latest = { next, prev };
      if (!inCall && !queued) {
        queued = true;
        queueMicrotask(flush);
      }
      return next;
    });
    inCall = false;
    flush();
  });
}

/**
 * Wraps a useState setter so every real change is saved. Create it once:
 * `const [set] = useState(() => persistedSetter(rawSet, save))` keeps its identity stable.
 */
export function persistedSetter<T>(rawSet: (update: (prev: T) => T) => void, save: (next: T) => void) {
  return (update: Update<T>): void => {
    void applyThenRun(
      rawSet,
      (prev) => (typeof update === 'function' ? (update as (p: T) => T)(prev) : update),
      (next, prev) => { if (!Object.is(next, prev)) save(next); },
    );
  };
}

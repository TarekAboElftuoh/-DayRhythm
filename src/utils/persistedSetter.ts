/** Persist on explicit setter calls only (AGENTS.md #5): mount and re-render never write. */
type Update<T> = T | ((prev: T) => T);

/** Write only when the stored string differs. */
export function writeStorage(key: string, raw: string): void {
  try {
    if (localStorage.getItem(key) !== raw) localStorage.setItem(key, raw);
  } catch {
    // ignore quota / private mode errors
  }
}

export const saveJson = (key: string) => (value: unknown): void => writeStorage(key, JSON.stringify(value));
export const saveFlag = (key: string) => (value: boolean): void => writeStorage(key, value ? '1' : '0');

/**
 * Wraps a useState setter so every real change is saved. Create it once:
 * `const [set] = useState(() => persistedSetter(rawSet, save))` keeps its identity stable.
 */
export function persistedSetter<T>(rawSet: (update: (prev: T) => T) => void, save: (next: T) => void) {
  return (update: Update<T>): void => {
    rawSet((prev) => {
      const next = typeof update === 'function' ? (update as (p: T) => T)(prev) : update;
      if (!Object.is(next, prev)) save(next);
      return next;
    });
  };
}

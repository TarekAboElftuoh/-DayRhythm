import { useMemo, useSyncExternalStore, type SetStateAction } from 'react';

/**
 * The live minute and the quiet-mode remainder, outside React state so a tick re-renders only its readers.
 * The app root must not call `useCurrentMinuteTick`: it reads `useMinuteDerived`, which re-renders on a changed result.
 */
let nowMin = 0;
let quietRemainingSec = 0;
const listeners = new Set<() => void>();

const notify = (): void => { for (const listener of [...listeners]) listener(); };

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const getMinuteTick = (): number => nowMin;
export const getQuietRemainingSec = (): number => quietRemainingSec;

/** First values of a fresh app mount. Runs during render, so it must not notify. */
export function seedMinuteTick(value: number): void { nowMin = value; }
export function seedQuietRemainingSec(value: number): void { quietRemainingSec = value; }

export function setMinuteTick(action: SetStateAction<number>): void {
  const next = typeof action === 'function' ? action(nowMin) : action;
  if (next === nowMin) return;
  nowMin = next;
  notify();
}

export function setQuietRemainingSec(action: SetStateAction<number>): void {
  const next = typeof action === 'function' ? action(quietRemainingSec) : action;
  if (next === quietRemainingSec) return;
  quietRemainingSec = next;
  notify();
}

/** Minute of day in the active zone. `active: false` pauses it for a mounted but hidden screen. */
export function useCurrentMinuteTick(active = true): number {
  const read = () => (active ? nowMin : -1);
  return useSyncExternalStore(subscribe, read, read);
}

/** Seconds of quiet mode as of its last change; 0 when off or "until I cancel it". */
export function useQuietCountdown(): number {
  return useSyncExternalStore(subscribe, getQuietRemainingSec, getQuietRemainingSec);
}

const sameContent = (a: unknown, b: unknown): boolean =>
  Object.is(a, b) || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

/** Runs `compute` once a minute and keeps the old reference while the content is equal. */
export function createMinuteSelector<T>(compute: (minute: number) => T): () => T {
  let cache: { minute: number; value: T } | null = null;
  return () => {
    if (cache && cache.minute === nowMin) return cache.value;
    const next = compute(nowMin);
    cache = { minute: nowMin, value: cache && sameContent(cache.value, next) ? cache.value : next };
    return cache.value;
  };
}

/** A value that depends on the minute: re-renders only when its content changes. Memoize `compute` (useCallback). */
export function useMinuteDerived<T>(compute: (minute: number) => T): T {
  const read = useMemo(() => createMinuteSelector(compute), [compute]);
  return useSyncExternalStore(subscribe, read, read);
}

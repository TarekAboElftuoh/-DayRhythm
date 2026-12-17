import { useEffect, useRef, useState } from 'react';

/** Dwell delay (ms) before revealing or switching secondary dial options while actively dragging. */
export const DIAL_REVEAL_SHOW_MS = 190;
/** Dwell delay (ms) before collapsing options mid-drag so brief direction reversals do not flicker. */
export const DIAL_REVEAL_HIDE_MS = 140;

/** Calm ease-out curve for dial option reveals (opacity/height). */
export const CALM_REVEAL_EASE = [0.22, 1, 0.36, 1] as const;

/** Pure delay resolver: immediate when idle/released/keyboard, dwell-paced while dragging. */
export function resolveCalmRevealDelay(
  prevKey: string,
  nextKey: string,
  isDragging: boolean,
): number {
  if (prevKey === nextKey || !isDragging) return 0;
  return nextKey ? DIAL_REVEAL_SHOW_MS : DIAL_REVEAL_HIDE_MS;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Calms rapid pop-in/out of secondary options while dragging across the radial dial.
 * - Idle (tap, chip click, keyboard, drag release): updates immediately without lag.
 * - Active drag: waits for a brief dwell so rapid sweeps across anchors or direction reversals stay still.
 * - Same key (e.g. live gap/slot edits on the active anchor): passes through immediately.
 */
export function useCalmDialReveal<T>(value: T, key: string, isDragging: boolean): T {
  const [shown, setShown] = useState<{ key: string; value: T }>({ key, value });
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const delay = resolveCalmRevealDelay(shown.key, key, isDragging);
    if (delay === 0) {
      // Plain-data values arrive as fresh objects every render: compare by content, or this effect loops forever.
      setShown((prev) => (prev.key === key && sameValue(prev.value, value) ? prev : { key, value }));
      return;
    }

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setShown({ key, value });
    }, delay);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [key, value, isDragging, shown.key]);

  if (!isDragging || shown.key === key) return value;
  return shown.value;
}

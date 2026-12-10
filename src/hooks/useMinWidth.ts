import { useCallback, useSyncExternalStore } from 'react';

const query = (px: number): MediaQueryList | null =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(`(min-width: ${px}px)`) : null;

/** True while the viewport is at least `px` wide; false on the server or without matchMedia. */
export function useMinWidth(px: number): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const media = query(px);
    media?.addEventListener('change', onChange);
    return () => media?.removeEventListener('change', onChange);
  }, [px]);
  return useSyncExternalStore(subscribe, () => query(px)?.matches ?? false, () => false);
}

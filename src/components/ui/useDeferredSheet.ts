import { useEffect, useRef, useState } from 'react';

/** Runs `task` once the browser is idle; returns a cancel function. */
export function runWhenIdle(task: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(task, { timeout: 3_000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(task, 1_000);
  return () => window.clearTimeout(id);
}

/**
 * Keeps a sheet's code out of the startup chunk without delaying its first open.
 * Returns true once the sheet may mount: after its code preloads on idle, or as soon as it opens.
 * It then stays mounted, so exit animations and draft state work as before.
 */
export function useDeferredSheet(load: () => Promise<unknown>, isOpen: boolean): boolean {
  const [preloaded, setPreloaded] = useState(false);
  const openedRef = useRef(false);
  if (isOpen) openedRef.current = true;

  useEffect(() => {
    let mounted = true;
    const cancel = runWhenIdle(() => {
      // A failed preload stays silent; opening the sheet tries again inside its error boundary.
      load().then(() => { if (mounted) setPreloaded(true); }, () => undefined);
    });
    return () => {
      mounted = false;
      cancel();
    };
  }, [load]);

  return preloaded || openedRef.current;
}

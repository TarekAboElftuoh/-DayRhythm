import { useEffect, useState } from 'react';

interface VisibleTickOptions {
  enabled?: boolean;
  secondaryDocument?: Document | null;
}

/** Refreshes a display while either of its documents is visible. */
export function useVisibleTick<T>(
  read: () => T,
  delay: number | ((value: T) => number | null),
  { enabled = true, secondaryDocument }: VisibleTickOptions = {},
): T {
  const [value, setValue] = useState(read);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') return;

    let timer: number | undefined;
    const stop = () => window.clearTimeout(timer);
    const tick = () => {
      stop();
      if (document.hidden && (!secondaryDocument || secondaryDocument.hidden)) return;

      const next = read();
      setValue(() => next);
      const wait = typeof delay === 'number' ? delay : delay(next);
      if (wait !== null) timer = window.setTimeout(tick, wait);
    };

    document.addEventListener('visibilitychange', tick);
    secondaryDocument?.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    tick();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', tick);
      secondaryDocument?.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [read, delay, enabled, secondaryDocument]);

  return value;
}

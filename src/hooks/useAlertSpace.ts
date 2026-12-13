import { useEffect } from 'react';

const GAP_PX = 12;

/** Publishes the alert stack's height as `--dr-alert-h`, so phone bottom sheets end above it. */
export function useAlertSpace(host: HTMLElement | null): void {
  useEffect(() => {
    if (!host || typeof ResizeObserver === 'undefined') return undefined;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      // offsetHeight ignores the entrance scale; an empty stack is 0px tall.
      const height = host.offsetHeight;
      if (height > 0) root.style.setProperty('--dr-alert-h', `${height + GAP_PX}px`);
      else root.style.removeProperty('--dr-alert-h');
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--dr-alert-h');
    };
  }, [host]);
}

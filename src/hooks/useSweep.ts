import { useCallback, useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../app/themeSwitch';

const SWEEP_ANIMATIONS = new Set(['dr-sweep', 'dr-sweep-rtl']);

/** Triggers a one-shot Living Horizon sweep on an element; respects `prefers-reduced-motion`. */
export function triggerSweep(el: HTMLElement | null): void {
  if (!el || prefersReducedMotion()) return;
  el.removeAttribute('data-sweep');
  void el.offsetWidth;
  el.setAttribute('data-sweep', '');
}

/** Clears `data-sweep` once the sweep animation completes. */
export function clearSweepOnEnd(el: HTMLElement | null, animationName: string): void {
  if (el && SWEEP_ANIMATIONS.has(animationName)) el.removeAttribute('data-sweep');
}

/** Ref-bound one-shot sweep hook. Optionally fires automatically on mount. */
export function useSweep<T extends HTMLElement = HTMLElement>(autoOnMount = false) {
  const ref = useRef<T | null>(null);
  const fireSweep = useCallback(() => { triggerSweep(ref.current); }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onEnd = (e: AnimationEvent) => {
      if (e.target === el) clearSweepOnEnd(el, e.animationName);
    };
    el.addEventListener('animationend', onEnd);
    if (autoOnMount) triggerSweep(el);
    return () => {
      el.removeEventListener('animationend', onEnd);
      el.removeAttribute('data-sweep');
    };
  }, [autoOnMount]);

  return { ref, fireSweep };
}

import { useCallback, useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../app/themeSwitch';
import { cancelAmbientPass } from './useAmbientGlassLight';

const SWEEP_ANIMATIONS = new Set(['dr-sweep', 'dr-sweep-rtl']);
const pendingFrame = new WeakMap<HTMLElement, number>();

/** Drops a pending or running sweep without touching layout. */
export function cancelSweep(el: HTMLElement | null): void {
  if (!el) return;
  const id = pendingFrame.get(el);
  if (id !== undefined && typeof window !== 'undefined') window.cancelAnimationFrame(id);
  pendingFrame.delete(el);
  el.removeAttribute('data-sweep');
}

/**
 * One-shot Living Horizon sweep. `armed` (no paint) blocks the ambient engine at once;
 * `run` lands two frames later so a re-tap restarts the animation with zero forced reflow.
 */
export function triggerSweep(el: HTMLElement | null): void {
  if (!el || typeof window === 'undefined' || prefersReducedMotion()) return;
  cancelSweep(el);
  cancelAmbientPass(el);
  el.setAttribute('data-sweep', 'armed');
  pendingFrame.set(el, window.requestAnimationFrame(() => {
    pendingFrame.set(el, window.requestAnimationFrame(() => {
      pendingFrame.delete(el);
      if (el.isConnected) el.setAttribute('data-sweep', 'run');
    }));
  }));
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
      cancelSweep(el);
    };
  }, [autoOnMount]);

  return { ref, fireSweep };
}

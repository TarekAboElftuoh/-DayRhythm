import { useCallback, useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../app/themeSwitch';
import { cancelAmbientPass } from './useAmbientGlassLight';

const SWEEP_ANIMATIONS = new Set(['dr-sweep', 'dr-sweep-rtl']);
const running = new WeakMap<HTMLElement, () => void>();
const pendingFrame = new WeakMap<HTMLElement, number>();

/** Drops a pending or running sweep without touching layout. */
export function cancelSweep(el: HTMLElement | null): void {
  if (!el) return;
  const id = pendingFrame.get(el);
  if (id !== undefined && typeof window !== 'undefined') window.cancelAnimationFrame(id);
  pendingFrame.delete(el);
  running.get(el)?.();
  running.delete(el);
  el.removeAttribute('data-sweep');
}

function runSweep(el: HTMLElement) {
  const finish = (event: AnimationEvent) => {
    if (event.target === el) clearSweepOnEnd(el, event.animationName);
  };
  // Mirrors --dr-sweep-modal-dur and --dr-sweep-dur without a style read.
  const duration = el.getAttribute('data-sweep-scope') === 'modal' ? 1200 : 600;
  const fallback = setTimeout(() => cancelSweep(el), duration + 120);
  el.addEventListener('animationend', finish);
  el.addEventListener('animationcancel', finish);
  running.set(el, () => {
    clearTimeout(fallback);
    el.removeEventListener('animationend', finish);
    el.removeEventListener('animationcancel', finish);
  });
  el.setAttribute('data-sweep', 'run');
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
      if (el.isConnected) runSweep(el);
    }));
  }));
}

/** Clears `data-sweep` once the sweep animation completes. */
export function clearSweepOnEnd(el: HTMLElement | null, animationName: string): void {
  if (el?.getAttribute('data-sweep') === 'run' && SWEEP_ANIMATIONS.has(animationName)) cancelSweep(el);
}

/** Ref-bound one-shot sweep hook. Optionally fires automatically on mount. */
export function useSweep<T extends HTMLElement = HTMLElement>(autoOnMount = false) {
  const ref = useRef<T | null>(null);
  const fireSweep = useCallback(() => { triggerSweep(ref.current); }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (autoOnMount) triggerSweep(el);
    return () => cancelSweep(el);
  }, [autoOnMount]);

  return { ref, fireSweep };
}

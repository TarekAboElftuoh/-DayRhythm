import { flushSync } from 'react-dom';
import { getAndroidBridge, getWindowsWebView } from '../services/nativeBridgeTypes';

/**
 * Single implementation of the Night ↔ Sun theme switch, shared by the local
 * toggle and the remote-sync path so both behave identically.
 *
 * - VT path (browsers with View Transitions): reveals the new theme with a
 *   curtain sweep over the previous snapshot.
 * - Fast CSS path (fallback / reduced motion):
 *   flips `theme-sun` immediately for a 1-frame CSS variable swap and defers
 *   React commit + native bridge sync until after paint.
 *
 * - Instant path (hidden page, or `instant` on return to the app): everything lands in one step,
 *   so the first frame the user sees is already the final theme.
 *
 * Returns true when no extra wave overlay is needed.
 */

let sequence = 0;
let cssCleanupTimer: number | null = null;
let cancelPendingCommit: (() => void) | null = null;
let cancelPendingChrome: (() => void) | null = null;

/** Schedules work after the current frame has painted. */
export function scheduleAfterPaint(fn: () => void): () => void {
  let cancelled = false;
  let timerId: number | null = null;
  let rafId: number | null = null;

  const run = () => {
    if (cancelled || typeof window === 'undefined') return;
    timerId = window.setTimeout(() => {
      timerId = null;
      if (!cancelled) fn();
    }, 0);
  };

  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      run();
    });
  } else {
    run();
  }

  return () => {
    cancelled = true;
    if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
    }
    if (timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timerId);
    }
  };
}

/** Keeps the browser/Android/Windows chrome in step with the active theme. */
export function syncWindowsTheme(nextSun: boolean) {
  try {
    getWindowsWebView()?.postMessage?.(JSON.stringify({ type: 'theme-sync', theme: nextSun ? 'sun' : 'amoled' }));
  } catch {
    // not running inside Windows WebView2
  }
}

export function syncNativeThemeChrome(nextSun: boolean) {
  try {
    getAndroidBridge()?.setThemeChrome?.(nextSun);
  } catch {
    // not running inside the Android shell
  }
  syncWindowsTheme(nextSun);
}

export function setThemeColorMeta(nextSun: boolean) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', nextSun ? '#F3F1EC' : '#000000');
}

export function applyThemeSwitch(
  nextSun: boolean,
  commit: () => void,
  reducedMotion: boolean,
  instant = false,
): boolean {
  const rootEl = document.documentElement;
  const id = ++sequence;

  if (cancelPendingCommit) {
    cancelPendingCommit();
    cancelPendingCommit = null;
  }
  if (cancelPendingChrome) {
    cancelPendingChrome();
    cancelPendingChrome = null;
  }
  if (cssCleanupTimer !== null) {
    window.clearTimeout(cssCleanupTimer);
    cssCleanupTimer = null;
  }

  setThemeColorMeta(nextSun);

  const docWithVT = document as Document & {
    startViewTransition?: (callback: () => void) => { finished: Promise<void> };
  };

  const hidden = document.visibilityState === 'hidden';
  if (hidden || instant) {
    rootEl.classList.remove('theme-sweeping', 'theme-sweep-to-sun', 'theme-sweep-to-night', 'theme-anim');
    rootEl.classList.toggle('theme-sun', nextSun);
    if (hidden) commit();
    else flushSync(commit);
    syncNativeThemeChrome(nextSun);
    return true;
  }

  if (
    reducedMotion ||
    typeof docWithVT.startViewTransition !== 'function'
  ) {
    rootEl.classList.remove('theme-sweeping', 'theme-sweep-to-sun', 'theme-sweep-to-night');
    if (!reducedMotion) rootEl.classList.add('theme-anim');
    else rootEl.classList.remove('theme-anim');

    rootEl.classList.toggle('theme-sun', nextSun);

    // Paint the new CSS variables first; defer React re-render and Android bridge calls.
    cancelPendingCommit = scheduleAfterPaint(() => {
      cancelPendingCommit = null;
      if (id === sequence) commit();
    });
    cancelPendingChrome = scheduleAfterPaint(() => {
      cancelPendingChrome = null;
      if (id === sequence) syncNativeThemeChrome(nextSun);
    });

    if (!reducedMotion) {
      cssCleanupTimer = window.setTimeout(() => {
        cssCleanupTimer = null;
        if (id === sequence) rootEl.classList.remove('theme-anim');
      }, 220);
    }
    return false;
  }

  rootEl.classList.remove('theme-anim', 'theme-sweep-to-sun', 'theme-sweep-to-night');
  rootEl.classList.add('theme-sweeping', nextSun ? 'theme-sweep-to-sun' : 'theme-sweep-to-night');
  window.setTimeout(() => {
    if (id === sequence) syncNativeThemeChrome(nextSun);
  }, 180);

  const transition = docWithVT.startViewTransition(() => {
    flushSync(commit);
    rootEl.classList.toggle('theme-sun', nextSun);
  });
  transition.finished.finally(() => {
    if (id !== sequence) return;
    rootEl.classList.remove('theme-sweeping', 'theme-sweep-to-sun', 'theme-sweep-to-night');
  });
  return true;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

import { flushSync } from 'react-dom';

/**
 * Single implementation of the Night ↔ Sun theme switch, shared by the local
 * toggle and the remote-sync path so both behave identically.
 *
 * - VT path (View Transitions API): the page is captured as a snapshot and
 *   revealed with a curtain. `theme-sweeping` disables per-element transitions
 *   only for this path, so the snapshot stays clean.
 * - CSS path (fallback / reduced motion / hidden tab): `theme-sun` is flipped
 *   synchronously and `theme-anim` enables short colour transitions on every
 *   element, so backgrounds fade instead of snapping.
 *
 * Returns true when the View Transition path was used.
 */

let sequence = 0;
let cssCleanupTimer: number | null = null;

/** Keeps the browser/Android chrome (theme-color meta, WebView + status bar) in step with the curtain. */
function syncThemeChrome(nextSun: boolean) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', nextSun ? '#eef1f4' : '#000000');
  try {
    (window as unknown as { DayRhythmNative?: { setThemeChrome?: (sun: boolean) => void } })
      .DayRhythmNative?.setThemeChrome?.(nextSun);
  } catch {
    // not running inside the Android shell
  }
}

export function applyThemeSwitch(
  nextSun: boolean,
  commit: () => void,
  reducedMotion: boolean,
): boolean {
  const rootEl = document.documentElement;
  const id = ++sequence;
  // Freeze per-element transitions (body's 220ms bg fade) BEFORE anything changes, so the
  // curtain snapshot and the theme flip never fight each other.
  if (!reducedMotion) rootEl.classList.add('theme-sweeping');
  // Native chrome follows the curtain: delayed to mid-sweep so status bar doesn't jump first.
  if (reducedMotion) syncThemeChrome(nextSun);
  else window.setTimeout(() => { if (id === sequence) syncThemeChrome(nextSun); }, 180);
  const docWithVT = document as Document & {
    startViewTransition?: (callback: () => void) => { finished: Promise<void> };
  };

  if (cssCleanupTimer !== null) {
    window.clearTimeout(cssCleanupTimer);
    cssCleanupTimer = null;
  }

  if (reducedMotion || document.visibilityState === 'hidden' || typeof docWithVT.startViewTransition !== 'function') {
    rootEl.classList.remove('theme-sweeping', 'theme-sweep-to-sun', 'theme-sweep-to-night');
    rootEl.classList.add('theme-anim');
    rootEl.classList.toggle('theme-sun', nextSun);
    commit();
    if (!reducedMotion) {
      // Matches the clip-path curtain overlay (themeWaveDirection) that the caller plays on top.
      cssCleanupTimer = window.setTimeout(() => {
        cssCleanupTimer = null;
        rootEl.classList.remove('theme-anim');
      }, 600);
    } else {
      rootEl.classList.remove('theme-anim');
    }
    return false;
  }

  rootEl.classList.remove('theme-anim', 'theme-sweep-to-sun', 'theme-sweep-to-night');
  rootEl.classList.add('theme-sweeping', nextSun ? 'theme-sweep-to-sun' : 'theme-sweep-to-night');
  const transition = docWithVT.startViewTransition(() => {
    flushSync(commit);
    rootEl.classList.toggle('theme-sun', nextSun);
  });
  transition.finished.finally(() => {
    // A newer switch has started: it owns the classes now.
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

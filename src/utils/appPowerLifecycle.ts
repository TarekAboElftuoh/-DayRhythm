/**
 * Background = 0 frames. While the page is hidden, `html[data-app-bg]` pauses every CSS animation (motion.css);
 * the browser itself stops rAF, and per-second repaints check `document.hidden`.
 *
 * Functional timers keep running on purpose: the minute tick (reminders), sync sockets, snoozes and alert audio.
 * The state is always read, never toggled: Android sends a second `visibilitychange` on resume.
 */
export const APP_BG_ATTR = 'data-app-bg';

export function startAppPowerLifecycle(doc: Document = document): () => void {
  const sync = () => {
    const hidden = doc.visibilityState === 'hidden';
    if (hidden === doc.documentElement.hasAttribute(APP_BG_ATTR)) return;
    if (hidden) doc.documentElement.setAttribute(APP_BG_ATTR, '1');
    else doc.documentElement.removeAttribute(APP_BG_ATTR);
  };
  sync();
  // Capture on window: runs before every other listener, so the first frame after return is already live.
  const target = doc.defaultView ?? doc;
  target.addEventListener('visibilitychange', sync, true);
  target.addEventListener('pageshow', sync, true);
  return () => {
    target.removeEventListener('visibilitychange', sync, true);
    target.removeEventListener('pageshow', sync, true);
    doc.documentElement.removeAttribute(APP_BG_ATTR);
  };
}

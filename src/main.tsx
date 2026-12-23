import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domMax } from 'framer-motion';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initErrorTracking } from './services/errorTracking';
// Fonts ship inside the app (work offline and don't block the first paint on a slow network).
import '@fontsource/cairo/arabic-400.css';
import '@fontsource/cairo/latin-400.css';
import '@fontsource/cairo/arabic-500.css';
import '@fontsource/cairo/latin-500.css';
import '@fontsource/cairo/arabic-600.css';
import '@fontsource/cairo/latin-600.css';
import '@fontsource/cairo/arabic-700.css';
import '@fontsource/cairo/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/jetbrains-mono/latin-600.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './styles/tokens.css';
import './index.css';

export type AppSurface = 'main' | 'quick';

/** Resolves the active surface from `location.search`; `'quick'` never mounts `App`. */
export function resolveSurface(search: string): AppSurface {
  const params = new URLSearchParams(search);
  return params.get('surface') === 'quick' ? 'quick' : 'main';
}

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target instanceof Element
    ? target
    : target instanceof Node
      ? target.parentElement
      : null;
  return Boolean(el?.closest('input, textarea, [contenteditable="true"]'));
}

let shellGuardsInstalled = false;

function installAppShellGuards(): void {
  if (shellGuardsInstalled || typeof document === 'undefined') return;
  shellGuardsInstalled = true;
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });
  document.addEventListener('selectstart', (e) => {
    if (!isEditableTarget(e.target)) e.preventDefault();
  });
  document.addEventListener('copy', (e) => {
    if (!isEditableTarget(e.target) && !isEditableTarget(document.activeElement)) {
      e.preventDefault();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Tab') {
      if (e.target instanceof Element && e.target.closest('[aria-modal="true"]')) return;
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

async function boot() {
  const rootEl = document.getElementById('root');
  if (!rootEl) return;
  installAppShellGuards();

  if (resolveSurface(window.location.search) === 'quick') {
    const { QuickOverlayRoot } = await import('./overlay/QuickOverlayRoot.tsx');
    createRoot(rootEl).render(
      <ErrorBoundary>
        <LazyMotion features={domMax} strict>
          <MotionConfig reducedMotion="user">
            <QuickOverlayRoot />
          </MotionConfig>
        </LazyMotion>
      </ErrorBoundary>,
    );
    return;
  }

  const [
    { default: App },
    { completePermanentLinkIfReturning },
    { applyFreshAccessToken },
  ] = await Promise.all([
    import('./App.tsx'),
    import('./services/googleOfflineAccess'),
    import('./services/googleCalendarAuth'),
  ]);

  // No-op unless VITE_SENTRY_DSN is set; must run before anything can throw.
  initErrorTracking();
  // Finish the "permanent Google link" redirect (if we're coming back from Google) before the app reads tokens.
  const linkResult = await completePermanentLinkIfReturning().catch(() => null);
  if (linkResult?.ok && linkResult.token && linkResult.uid) {
    applyFreshAccessToken(linkResult.uid, linkResult.token.accessToken, linkResult.token.expiresInSec);
  }
  if (linkResult) {
    (window as Window & { __dayRhythmPermanentLinkResult?: unknown }).__dayRhythmPermanentLinkResult = linkResult;
  }

  createRoot(rootEl).render(
    <ErrorBoundary>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <App />
        </MotionConfig>
      </LazyMotion>
    </ErrorBoundary>,
  );
}

const CHUNK_RELOAD_KEY = 'dayrhythm_chunk_reload_at_v1';

function reloadOnceForStaleAssets() {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch { /* ignore */ }
  window.location.reload();
}

function installSwAndChunkRecovery() {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    reloadOnceForStaleAssets();
  });
  if ('serviceWorker' in navigator) {
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) reloadOnceForStaleAssets();
      hadController = true;
    });
  }
}

function renderBootFallback(rootEl: HTMLElement) {
  rootEl.innerHTML =
    '<div dir="rtl" style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#000;color:#fff;font-family:system-ui,sans-serif;text-align:center">' +
    '<div style="max-width:360px"><p style="font-size:15px;margin:0 0 12px">تم تحديث التطبيق أو تعذّر تحميل الملفات.</p>' +
    '<button type="button" onclick="window.location.reload()" style="min-height:44px;padding:10px 20px;border-radius:12px;border:1px solid #0B6E58;background:#0B6E58;color:#fff;font-size:14px;font-weight:700;cursor:pointer">تحديث الصفحة</button></div></div>';
}

if (typeof document !== 'undefined' && document.getElementById('root')) {
  installSwAndChunkRecovery();
  void boot().catch(() => {
    const rootEl = document.getElementById('root');
    if (rootEl) renderBootFallback(rootEl);
  });
}

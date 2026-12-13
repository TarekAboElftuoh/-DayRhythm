import { useEffect, useRef, useState } from 'react';

export function resolveKeyboardOpen(nativeIme: boolean | null, shrunk: boolean, editableFocused: boolean): boolean {
  return nativeIme ?? (shrunk && editableFocused);
}

function hasEditableFocus(): boolean {
  const field = document.activeElement;
  if (field instanceof HTMLElement && field.isContentEditable) return true;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return false;
  if (field.readOnly || field.disabled || field.inputMode === 'none') return false;
  return field instanceof HTMLTextAreaElement || /^(text|email|number|password|search|tel|url)$/.test(field.type);
}

function currentViewportHeight(): number {
  if (typeof window === 'undefined') return 0;
  const vvH = window.visualViewport?.height;
  return typeof vvH === 'number' && vvH > 0 ? Math.min(window.innerHeight, vvH) : window.innerHeight;
}

/**
 * Detects whether the mobile virtual keyboard is likely open via Android native IME insets
 * or shrunk layout/visual viewport (supports adjustResize).
 */
export function useMobileKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const baselineHeightRef = useRef(0);
  const lastWidthRef = useRef(0);
  const nativeImeRef = useRef<boolean | null>(null);

  useEffect(() => {
    baselineHeightRef.current = currentViewportHeight();
    lastWidthRef.current = window.innerWidth;

    let rafId = 0;
    const sync = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const width = window.innerWidth;
        const height = currentViewportHeight();
        if (Math.abs(width - lastWidthRef.current) > 40) {
          lastWidthRef.current = width;
          baselineHeightRef.current = height;
        } else if (height > baselineHeightRef.current) {
          baselineHeightRef.current = height;
        }

        const shrunk = baselineHeightRef.current - height > 140;
        const nativeIme = nativeImeRef.current;
        setKeyboardOpen(resolveKeyboardOpen(nativeIme, shrunk, hasEditableFocus()));
      });
    };

    const onNativeIme = (e: Event) => {
      const detail: unknown = e instanceof CustomEvent ? e.detail : null;
      if (detail && typeof detail === 'object' && 'open' in detail && typeof detail.open === 'boolean') {
        nativeImeRef.current = detail.open;
        sync();
      }
    };

    const vv = window.visualViewport;
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', sync);
    window.addEventListener('resize', sync);
    window.addEventListener('dayrhythm:ime-changed', onNativeIme);
    vv?.addEventListener('resize', sync);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('focusin', sync);
      document.removeEventListener('focusout', sync);
      window.removeEventListener('resize', sync);
      window.removeEventListener('dayrhythm:ime-changed', onNativeIme);
      vv?.removeEventListener('resize', sync);
    };
  }, []);

  return keyboardOpen;
}

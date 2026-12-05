import { useEffect, useRef, useState } from 'react';

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'range',
  'color',
  'hidden',
]);

function isTextInputFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase());
  }
  return (el as HTMLElement).isContentEditable === true;
}

function currentViewportHeight(): number {
  if (typeof window === 'undefined') return 0;
  const vvH = window.visualViewport?.height;
  return typeof vvH === 'number' && vvH > 0 ? Math.min(window.innerHeight, vvH) : window.innerHeight;
}

/**
 * Detects whether the mobile virtual keyboard is likely open via Android native IME insets,
 * focused text input, or shrunk layout/visual viewport (supports adjustResize).
 */
export function useMobileKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(() => isTextInputFocused());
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
        if (nativeIme !== null) {
          setKeyboardOpen(nativeIme || shrunk);
          return;
        }
        setKeyboardOpen(isTextInputFocused() || shrunk);
      });
    };

    const onNativeIme = (e: Event) => {
      const detail = (e as CustomEvent<{ open?: boolean }>).detail;
      if (typeof detail?.open === 'boolean') {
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

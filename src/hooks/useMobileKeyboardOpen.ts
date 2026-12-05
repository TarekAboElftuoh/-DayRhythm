import { useEffect, useState } from 'react';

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

function isViewportShrunkForKeyboard(): boolean {
  if (typeof window === 'undefined' || !window.visualViewport) return false;
  return window.innerHeight - window.visualViewport.height > 140;
}

/**
 * Detects whether the mobile virtual keyboard is likely open (focused text input or shrunk visualViewport).
 */
export function useMobileKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    let rafId = 0;
    const sync = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setKeyboardOpen(isTextInputFocused() || isViewportShrunkForKeyboard());
      });
    };

    const vv = window.visualViewport;
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', sync);
    vv?.addEventListener('resize', sync);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('focusin', sync);
      document.removeEventListener('focusout', sync);
      vv?.removeEventListener('resize', sync);
    };
  }, []);

  return keyboardOpen;
}

import React, { useEffect, useRef } from 'react';
import { AnimatePresence, m } from 'framer-motion';

export const MODAL_TRANSITION = { duration: 0.19, ease: 'easeOut' } as const;

const FOCUSABLE_SELECTOR =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

const getFocusable = (container: HTMLElement): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0
  );

export interface PcModalFrameProps {
  isOpen: boolean;
  onClose?: () => void;
  backdropClassName: string;
  panelClassName: string;
  dir?: 'rtl' | 'ltr';
  ariaLabel?: string;
  focusOnMount?: boolean;
  onEscape?: () => void;
  children: React.ReactNode;
}

/** GPU-only (~190ms opacity + transform) PC modal backdrop & panel with AnimatePresence exit. */
export const PcModalFrame: React.FC<PcModalFrameProps> = ({
  isOpen,
  onClose,
  backdropClassName,
  panelClassName,
  dir,
  ariaLabel,
  focusOnMount,
  onEscape,
  children,
}) => {
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const focusOnMountRef = useRef(focusOnMount);
  focusOnMountRef.current = focusOnMount;

  if (isOpen && !wasOpenRef.current) {
    prevFocusRef.current =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }

  useEffect(() => {
    wasOpenRef.current = isOpen;
    if (!isOpen) return;

    const backdrop = backdropRef.current;
    if (backdrop && !backdrop.contains(document.activeElement)) {
      if (focusOnMountRef.current) {
        backdrop.focus();
      } else {
        const focusables = getFocusable(panelRef.current ?? backdrop);
        (focusables[0] ?? backdrop).focus();
      }
    }

    return () => {
      const prev = prevFocusRef.current;
      prevFocusRef.current = null;
      if (prev && prev.isConnected) prev.focus();
    };
  }, [isOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape' && onEscape) {
      onEscape();
      return;
    }
    if (e.key !== 'Tab') return;

    const container = panelRef.current ?? backdropRef.current;
    if (!container) return;

    const focusables = getFocusable(container);
    if (focusables.length === 0) {
      e.preventDefault();
      backdropRef.current?.focus();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (e.shiftKey) {
      if (active === first || !container.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <m.div
          key="pc-modal-backdrop"
          ref={backdropRef}
          dir={dir}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={MODAL_TRANSITION}
          className={backdropClassName}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          tabIndex={-1}
          onKeyDown={handleKeyDown}
          onClick={onClose ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}
        >
          <m.div
            key="pc-modal-panel"
            ref={panelRef}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={MODAL_TRANSITION}
            className={panelClassName}
          >
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
};

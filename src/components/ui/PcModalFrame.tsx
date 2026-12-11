import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { useModalMotion } from './modalMotion';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { cancelSweep, clearSweepOnEnd, triggerSweep } from '../../hooks/useSweep';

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
  /** Android back, when it must differ from onClose/onEscape. */
  onBack?: () => void;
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
  onBack,
  children,
}) => {
  // Registered while open even without a closer, so back never reaches what sits underneath.
  useBackPressHandler(isOpen, () => (onBack ?? onClose ?? onEscape)?.());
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

    const sweepTimer = window.setTimeout(() => {
      triggerSweep(panelRef.current);
    }, 200);

    return () => {
      window.clearTimeout(sweepTimer);
      cancelSweep(panelRef.current);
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

  const motion = useModalMotion();

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <m.div
          key="pc-modal-backdrop"
          ref={backdropRef}
          dir={dir}
          {...motion.backdrop}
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
            data-sweep-scope="modal"
            {...motion.panel}
            onAnimationEnd={(e) => { if (e.target === panelRef.current) clearSweepOnEnd(panelRef.current, e.animationName); }}
            className={panelClassName}
          >
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

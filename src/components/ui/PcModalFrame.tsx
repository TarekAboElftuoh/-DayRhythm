import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { useModalMotion } from './modalMotion';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { cancelSweep, triggerSweep } from '../../hooks/useSweep';

const FOCUSABLE_SELECTOR =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

const getFocusable = (container: HTMLElement): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert],[aria-hidden="true"]')
      && el.getClientRects().length > 0
  );

// A calendar or another modal may be portaled above this frame.
const activeModal = () => Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]:not([inert])')).at(-1);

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
  const backdropPress = useRef(false);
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
    if (!backdrop) return;
    backdrop.inert = false;
    const focusInside = () => {
      if (focusOnMountRef.current) {
        backdrop.focus({ preventScroll: true });
      } else {
        const focusables = getFocusable(panelRef.current ?? backdrop);
        (focusables[0] ?? backdrop).focus({ preventScroll: true });
      }
    };
    const containFocus = () => {
      if (activeModal() === backdrop && !backdrop.contains(document.activeElement)) focusInside();
    };
    containFocus();
    document.addEventListener('focusin', containFocus);

    // The inline date picker mounts a sibling portal without its own focus manager.
    let opener: HTMLElement | null = null;
    const portals = new MutationObserver(() => {
      const top = activeModal();
      const active = document.activeElement;
      if (top === backdrop && opener) {
        if (active === document.body && opener.isConnected) opener.focus({ preventScroll: true });
        opener = null;
      } else if (top && top !== backdrop && active instanceof HTMLElement && backdrop.contains(active)
        && active.matches('[aria-haspopup="dialog"][aria-expanded="true"]')) {
        opener = active;
        getFocusable(top)[0]?.focus({ preventScroll: true });
      }
    });
    portals.observe(document.body, { childList: true });

    const panel = panelRef.current;
    const sweepTimer = window.setTimeout(() => {
      triggerSweep(panel);
    }, 200);

    return () => {
      portals.disconnect();
      document.removeEventListener('focusin', containFocus);
      window.clearTimeout(sweepTimer);
      cancelSweep(panel);
      const restore = activeModal() === backdrop || !backdrop.isConnected;
      backdrop.inert = true;
      const prev = prevFocusRef.current;
      if (restore && prev?.isConnected) prev.focus({ preventScroll: true });
    };
  }, [isOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.nativeEvent.isComposing || (e.key !== 'Tab' && e.key !== 'Escape')) return;
    const top = activeModal();
    if (!top) return;
    if (e.key === 'Escape') {
      if (top !== e.currentTarget) return;
      e.preventDefault();
      e.stopPropagation();
      (onEscape ?? onClose)?.();
      return;
    }
    const container = top === e.currentTarget ? (panelRef.current ?? top) : top;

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
          onPointerDownCapture={(e) => { backdropPress.current = e.target === e.currentTarget; }}
          onPointerCancel={() => { backdropPress.current = false; }}
          onClick={(e) => {
            if (e.target === e.currentTarget && backdropPress.current) onClose?.();
            backdropPress.current = false;
          }}
        >
          <m.div
            key="pc-modal-panel"
            ref={panelRef}
            data-sweep-scope="modal"
            {...motion.panel}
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

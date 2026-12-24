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
      const active = document.activeElement;
      // A dropdown opened from this dialog is portaled to body but still belongs to it.
      if (activeModal() !== backdrop || backdrop.contains(active) || active?.closest?.('[data-dr-portal-menu]')) return;
      focusInside();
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
    }, 120);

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
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    if (e.key === 'Tab') {
      const list = getFocusable(e.currentTarget);
      if (list.length === 0) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (active === first || !e.currentTarget.contains(active))) {
        e.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!e.shiftKey && (active === last || !e.currentTarget.contains(active))) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
      e.stopPropagation();
      return;
    }
    if (e.key !== 'Escape') return;
    const top = activeModal();
    if (!top || top !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    (onEscape ?? onClose)?.();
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

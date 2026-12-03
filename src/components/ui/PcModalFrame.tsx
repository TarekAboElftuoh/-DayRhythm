import React from 'react';
import { AnimatePresence, m } from 'framer-motion';

export const MODAL_TRANSITION = { duration: 0.19, ease: 'easeOut' } as const;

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
}) => (
  <AnimatePresence>
    {isOpen && (
      <m.div
        key="pc-modal-backdrop"
        dir={dir}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={MODAL_TRANSITION}
        className={backdropClassName}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={focusOnMount || onEscape ? -1 : undefined}
        ref={focusOnMount ? (el) => el?.focus() : undefined}
        onKeyDown={onEscape ? (e) => { if (e.key === 'Escape') onEscape(); } : undefined}
        onClick={onClose ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}
      >
        <m.div
          key="pc-modal-panel"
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

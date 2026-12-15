import React, { useEffect, useId, useRef } from 'react';
import { useSheetSweep } from '../../timeline/useSheetSweep';
import { createPortal } from 'react-dom';
import { FormSection } from './FormSection';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { ModalCloseButton } from '../../ui/ModalCloseButton';
import { sheetTitle } from '../../ui/sheetTokens';
import { useBackPressHandler } from '../../../utils/useBackPressHandler';

export interface MedSheetShellProps {
  open: boolean;
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  isSaving?: boolean;
  hasUnsavedChanges?: boolean;
  /** Called on dismiss attempt when hasUnsavedChanges is true; return true to allow closing. */
  onConfirmDiscard?: () => boolean | Promise<boolean>;
  footer?: React.ReactNode;
  navigation?: React.ReactNode;
  pageKey?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Responsive medication form shell:
 * - Mobile: bottom sheet (`rounded-[28px]`, `max-h-[92dvh]`, `--backdrop-scrim`, sticky safe-area footer).
 * - Desktop (`lg:`): centered dialog (`max-w-[880px]`) with two-column body layout.
 */
export const MedSheetShell: React.FC<MedSheetShellProps> = ({
  open,
  title,
  subtitle,
  onClose,
  isSaving = false,
  hasUnsavedChanges = false,
  onConfirmDiscard,
  footer,
  navigation,
  pageKey,
  children,
  className = '',
}) => {
  const pressOnBackdropRef = useRef(false);
  const reduced = useReducedMotion();
  const scrollArea = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scrollArea.current) scrollArea.current.scrollTop = 0; }, [pageKey]);
  const titleId = useId();
  const panelRef = useSheetSweep(open);

  const attemptClose = async () => {
    if (isSaving) return;
    if (hasUnsavedChanges && onConfirmDiscard) {
      const ok = await onConfirmDiscard();
      if (!ok) return;
    }
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const origin = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    return () => { if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true }); };
  }, [open, panelRef]);

  useBackPressHandler(open, () => void attemptClose(), 'sheet');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void attemptClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isSaving, hasUnsavedChanges, onConfirmDiscard, onClose]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence propagate>
      {open && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.24 }}
          className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-[var(--backdrop-scrim)] px-2 pt-[max(16px,env(safe-area-inset-top))] pb-[calc(8px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] lg:p-6 lg:pb-[calc(24px+var(--dr-alert-h,0px))]"
          onPointerDown={(e) => {
            pressOnBackdropRef.current = e.target === e.currentTarget;
          }}
          onClick={() => {
            if (pressOnBackdropRef.current) void attemptClose();
          }}
        >
          <m.div
            inert={!open}
            ref={panelRef} data-sweep-scope="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            onKeyDown={event => {
              if (event.key !== 'Tab') return;
              const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
                'button:enabled, input:enabled, select:enabled, summary, [tabindex="0"]',
              )).filter(el => el.getClientRects().length && !el.closest('[inert]'));
              const first = controls[0], last = controls.at(-1);
              if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) {
                event.preventDefault();
                last?.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
              }
            }}
            dir="rtl"
            initial={{ y: reduced ? 0 : 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: reduced ? 0 : 12, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.28, ease: [0.25, 0.1, 0.25, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`flex flex-col w-full lg:max-w-[880px] max-h-[min(92dvh,100%)] rounded-[28px] lg:rounded-2xl border border-hairline bg-[var(--dr-modal-surface)] text-ink [letter-spacing:0] overflow-hidden outline-none ${className}`.trim()}
          >
            <header className="shrink-0 flex items-center justify-between gap-3 px-5 py-2 lg:px-6 border-b border-hairline">
              <div className="min-w-0">
                <h2 id={titleId} className={`${sheetTitle} [overflow-wrap:anywhere]`}>
                  {title}
                </h2>
                {subtitle && (
                  <div className="text-xs text-[var(--text-muted)] [overflow-wrap:anywhere] mt-1">
                    {subtitle}
                  </div>
                )}
              </div>
              <ModalCloseButton onClose={() => void attemptClose()} />
            </header>

            {navigation && <div className="shrink-0 px-5 pt-2 lg:px-6">{navigation}</div>}
            <div ref={scrollArea} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3 lg:px-6 lg:py-4">
              <FormSection view={pageKey}>{children}</FormSection>
            </div>

            {footer && (
              <footer className="shrink-0 border-t border-[var(--dr-modal-footer-border)] bg-[var(--dr-modal-footer-surface)] px-5 py-2 lg:px-6">
                {footer}
              </footer>
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

import React, { useEffect, useRef } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { X } from 'lucide-react';
import { MotionMaxScope } from '../../ui/MotionMaxScope';
import { SCRUB_SPRING } from '../../ui/scrub/tokens';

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
  children: React.ReactNode;
  className?: string;
}

/**
 * Responsive medication form shell:
 * - Mobile: bottom sheet (`rounded-t-3xl`, `max-h-[92dvh]`, plain `bg-black/80` scrim, sticky safe-area footer).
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
  children,
  className = '',
}) => {
  const pressOnBackdropRef = useRef(false);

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
    const onBack = (e: Event) => {
      e.preventDefault();
      void attemptClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void attemptClose();
      }
    };
    window.addEventListener('dayrhythm:back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('dayrhythm:back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isSaving, hasUnsavedChanges, onConfirmDiscard, onClose]);

  return (
    <MotionMaxScope>
      <AnimatePresence>
        {open && (
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/80 p-0 lg:p-6"
            onPointerDown={(e) => {
              pressOnBackdropRef.current = e.target === e.currentTarget;
            }}
            onClick={() => {
              if (pressOnBackdropRef.current) void attemptClose();
            }}
          >
            <m.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="med-sheet-shell-title"
              dir="rtl"
              initial={{ y: 36, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 28, opacity: 0, scale: 0.98 }}
              transition={SCRUB_SPRING}
              onClick={(e) => e.stopPropagation()}
              className={`flex flex-col w-full lg:max-w-[880px] max-h-[92dvh] rounded-t-3xl lg:rounded-2xl border border-white/[0.08] bg-black text-white [html.theme-sun_&]:bg-[#eef1f4] [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:text-black overflow-hidden ${className}`.trim()}
            >
              <header className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 lg:px-6 lg:py-4 border-b border-white/[0.08] [html.theme-sun_&]:border-black/10">
                <div className="min-w-0">
                  <h2 id="med-sheet-shell-title" className="text-base font-bold truncate">
                    {title}
                  </h2>
                  {subtitle && (
                    <div className="text-xs text-zinc-400 [html.theme-sun_&]:text-zinc-600 truncate mt-0.5">
                      {subtitle}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void attemptClose()}
                  disabled={isSaving}
                  aria-label="إغلاق"
                  className="min-h-[44px] min-w-[44px] shrink-0 inline-flex items-center justify-center rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-[#18181B] [html.theme-sun_&]:bg-black/[0.04] text-zinc-300 [html.theme-sun_&]:text-zinc-700 hover:text-white [html.theme-sun_&]:hover:text-black cursor-pointer disabled:opacity-40 transition-colors"
                >
                  <X strokeWidth={1.75} className="w-5 h-5" />
                </button>
              </header>

              <div className="flex-1 overflow-y-auto px-4 py-4 lg:px-6 lg:py-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-start">
                  {children}
                </div>
              </div>

              {footer && (
                <footer className="sticky bottom-0 shrink-0 border-t border-white/[0.08] [html.theme-sun_&]:border-black/10 bg-black [html.theme-sun_&]:bg-[#eef1f4] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-6 lg:py-4">
                  {footer}
                </footer>
              )}
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
    </MotionMaxScope>
  );
};

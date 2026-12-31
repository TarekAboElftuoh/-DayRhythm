import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';

interface JumpToNowChipProps {
  visible: boolean;
  direction: 'up' | 'down' | null;
  language: AppLanguage;
  onJump: () => void;
}

export const JumpToNowChip: React.FC<JumpToNowChipProps> = ({
  visible,
  direction,
  language,
  onJump,
}) => {
  const reducedMotion = useReducedMotion();
  const Icon = direction === 'up' ? ArrowUp : direction === 'down' ? ArrowDown : null;
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div dir="rtl" data-now-chip="" className="pointer-events-none fixed inset-x-0 bottom-[calc(64px+max(8px,env(safe-area-inset-bottom))+var(--dr-alert-space,0px))] z-40 flex justify-center md:bottom-[calc(16px+var(--dr-alert-h,0px))]">
      <AnimatePresence>
        {visible && (
          <m.button
            type="button"
            onClick={onJump}
            aria-label={language === 'en' ? 'Jump to now' : 'الانتقال إلى الآن'}
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={{ duration: reducedMotion ? 0 : 0.16, ease: 'easeOut' }}
            className="dr-press dr-press--chip pointer-events-auto inline-flex size-11 items-center justify-center rounded-full dr-phone-meta text-[13px] font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] cursor-pointer"
          >
            <span className="flex h-11 w-8 flex-col items-center justify-center rounded-full border border-hairline bg-[var(--dr-modal-surface)] leading-4">
              {language === 'en' ? 'Now' : 'الآن'}
              {Icon && <Icon strokeWidth={2} className={`size-3 text-[var(--dr-aqua)] ${direction === 'up' ? 'order-first' : ''}`} aria-hidden="true" />}
            </span>
          </m.button>
        )}
      </AnimatePresence>
    </div>,
    document.body
  );
};

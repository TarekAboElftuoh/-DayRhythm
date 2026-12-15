import React from 'react';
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
  return (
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
          className="dr-press dr-press--chip pointer-events-auto inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full border border-hairline bg-[var(--dr-modal-surface)] px-3.5 py-1.5 text-[13px] font-medium text-ink transition-colors hover:border-[var(--dr-aqua)]/75 hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] cursor-pointer"
        >
          <span className="h-2 w-2 rounded-full bg-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
          <span>{language === 'en' ? <bdi dir="ltr">Now</bdi> : 'الآن'}</span>
          {Icon && <Icon strokeWidth={2} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        </m.button>
      )}
    </AnimatePresence>
  );
};

import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';

interface CollapseGridChipProps {
  visible: boolean;
  language: AppLanguage;
  onCollapse: () => void;
}

/** Sticky collapse chip stacked above JumpToNowChip inside TimeGrid. */
export const CollapseGridChip: React.FC<CollapseGridChipProps> = ({
  visible,
  language,
  onCollapse,
}) => {
  const reducedMotion = useReducedMotion();
  const label = language === 'ar' ? 'طيّ الفجوة' : 'Collapse';

  return (
    <AnimatePresence>
      {visible && (
        <m.button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCollapse();
          }}
          aria-label={label}
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          transition={{ duration: reducedMotion ? 0 : 0.16, ease: 'easeOut' }}
          className="dr-press dr-press--chip pointer-events-auto inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full border border-hairline bg-[var(--dr-modal-surface)] px-3.5 py-1.5 dr-phone-meta text-[13px] font-medium text-ink transition-colors hover:border-[var(--dr-aqua)]/75 hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] cursor-pointer"
        >
          <X strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </m.button>
      )}
    </AnimatePresence>
  );
};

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
          initial={reducedMotion ? false : { opacity: 0.55 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.19, ease: 'easeOut' }}
          className="pointer-events-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white px-3.5 py-2 text-xs font-bold text-[var(--text-primary)] shadow-lg transition-colors hover:border-[var(--dr-aqua)]/75 hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] cursor-pointer"
        >
          <X strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </m.button>
      )}
    </AnimatePresence>
  );
};

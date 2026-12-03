import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';

interface CollapseGridChipProps {
  visible: boolean;
  nowChipVisible: boolean;
  language: AppLanguage;
  onCollapse: () => void;
}

/** Fixed collapse chip at end-4, stacked above JumpToNowChip when visible. */
export const CollapseGridChip: React.FC<CollapseGridChipProps> = ({
  visible,
  nowChipVisible,
  language,
  onCollapse,
}) => {
  const reducedMotion = useReducedMotion();
  const label = language === 'ar' ? 'طيّ الفجوة' : 'Collapse';
  const bottomClass = nowChipVisible
    ? 'bottom-[calc(8rem+env(safe-area-inset-bottom))] md:bottom-[4.75rem]'
    : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6';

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
          className={`fixed ${bottomClass} end-4 z-30 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#7FFFD4]/45 bg-[#000000]/95 px-3.5 py-2 text-xs font-bold text-[var(--dr-aqua)] shadow-[0_8px_24px_rgba(0,0,0,0.9)] backdrop-blur-md transition-colors hover:border-[#7FFFD4]/75 hover:bg-[#06120F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7FFFD4] cursor-pointer`}
        >
          <X strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </m.button>
      )}
    </AnimatePresence>
  );
};

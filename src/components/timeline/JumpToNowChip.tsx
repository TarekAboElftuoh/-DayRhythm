import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { SPRING_SNAPPY } from './types';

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
  const Icon = direction === 'up' ? ArrowUp : direction === 'down' ? ArrowDown : null;
  return (
    <AnimatePresence>
      {visible && (
        <m.button
          type="button"
          onClick={onJump}
          aria-label={language === 'en' ? 'Jump to now' : 'الانتقال إلى الآن'}
          initial={{ opacity: 0, y: 12, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.94 }}
          whileTap={{ scale: 0.94 }}
          transition={SPRING_SNAPPY}
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 end-4 z-30 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#7FFFD4]/45 bg-[#000000]/95 px-3.5 py-2 text-xs font-bold text-[var(--dr-aqua)] shadow-[0_8px_24px_rgba(0,0,0,0.9)] backdrop-blur-md transition-colors hover:border-[#7FFFD4]/75 hover:bg-[#06120F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7FFFD4] cursor-pointer"
        >
          <span className="h-2 w-2 rounded-full bg-[var(--dr-aqua)] animate-pulse shrink-0" aria-hidden="true" />
          <span>الآن</span>
          {Icon && <Icon strokeWidth={2} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        </m.button>
      )}
    </AnimatePresence>
  );
};

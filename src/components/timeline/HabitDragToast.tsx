import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { HabitDragToastState } from './types';
import { SCRUB_SPRING } from '../ui/scrub/tokens';
import { FluentEmoji } from '../FluentEmoji';
import { TimeText } from '../ui/TimeText';

export interface HabitDragToastProps {
  language: AppLanguage;
  habitToast?: HabitDragToastState | null;
  pinLabel?: string;
  onUndoHabitDrag?: () => void;
  onPinHabitDrag?: () => void;
}

export const HabitDragToast: React.FC<HabitDragToastProps> = ({
  language,
  habitToast,
  pinLabel = 'تثبيت دائم',
  onUndoHabitDrag,
  onPinHabitDrag,
}) => (
  <AnimatePresence>
    {habitToast && (
      <m.div
        role="status"
        aria-live="polite"
        dir="rtl"
        initial={{ opacity: 0, y: 16, x: '-50%' }}
        animate={{ opacity: 1, y: 0, x: '-50%' }}
        exit={{ opacity: 0, y: 12, x: '-50%' }}
        transition={SCRUB_SPRING}
        className="fixed bottom-[calc(11.25rem+env(safe-area-inset-bottom))] md:bottom-24 left-1/2 z-40 flex max-w-[calc(100vw-1.5rem)] items-center gap-2 glass-pill rounded-full px-3 py-1.5 dr-phone-meta text-xs"
      >
        <span className="truncate font-medium text-ink">
          <FluentEmoji emoji={habitToast.emoji} size={14} className="align-[-2px] me-1" />
          {habitToast.habit.title}
        </span>
        <span className="shrink-0 font-mono-tabular font-digits text-[var(--dr-aqua)]">
          <TimeText value={formatMinutes12h(habitToast.nextStartMin, language)} />
        </span>
        <div className="flex shrink-0 items-center gap-1 border-s border-hairline ps-2">
          {onUndoHabitDrag && (
            <button
              type="button"
              onClick={onUndoHabitDrag}
              className="dr-press dr-press--chip min-h-[44px] sm:min-h-[32px] rounded-full px-2.5 py-1 dr-phone-meta text-xs font-semibold text-ink transition-colors hover:bg-[var(--border-locked)] hover:text-ink cursor-pointer"
            >
              تراجع
            </button>
          )}
          {onPinHabitDrag && (
            <button
              type="button"
              onClick={onPinHabitDrag}
              className="dr-press dr-press--chip min-h-[44px] sm:min-h-[32px] rounded-full bg-[var(--dr-aqua)]/15 px-2.5 py-1 dr-phone-meta text-xs font-bold text-[var(--dr-aqua)] transition-colors hover:bg-[var(--dr-aqua)]/25 cursor-pointer"
            >
              {pinLabel}
            </button>
          )}
        </div>
      </m.div>
    )}
  </AnimatePresence>
);

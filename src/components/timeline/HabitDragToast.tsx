import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { HabitDragToastState } from './types';
import { SCRUB_SPRING } from '../ui/scrub/tokens';
import { FluentEmoji } from '../FluentEmoji';
import { getUndoDock } from '../ui/UndoPill';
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
}) => typeof document === 'undefined' ? null : createPortal(
  <AnimatePresence>
    {habitToast && (
      <m.div
        role="status"
        aria-live="polite"
        dir="rtl"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 12 }}
        transition={SCRUB_SPRING}
        className="pointer-events-auto flex max-w-full items-center gap-2 glass-pill rounded-full px-3 py-1.5 dr-phone-meta text-xs"
      >
        <bdi dir="auto" className="min-w-0 truncate font-medium text-ink">
          <FluentEmoji emoji={habitToast.emoji} size={14} className="align-[-2px] me-1" />
          {habitToast.habit.title}
        </bdi>
        <span className="shrink-0 font-mono-tabular font-digits text-[var(--dr-aqua)]">
          <TimeText value={formatMinutes12h(habitToast.nextStartMin, language)} />
        </span>
        <div className="flex shrink-0 items-center gap-1 border-s border-hairline ps-2">
          {onUndoHabitDrag && (
            <button
              type="button"
              onClick={onUndoHabitDrag}
              className="dr-press dr-press--chip min-h-[44px] pointer-fine:sm:min-h-[32px] rounded-full px-2.5 py-1 dr-phone-meta text-xs font-semibold text-ink transition-colors hover:bg-[var(--border-locked)] hover:text-ink cursor-pointer"
            >
              تراجع
            </button>
          )}
          {onPinHabitDrag && (
            <button
              type="button"
              onClick={onPinHabitDrag}
              className="dr-press dr-press--chip min-h-[44px] pointer-fine:sm:min-h-[32px] rounded-full bg-[var(--dr-aqua)]/15 px-2.5 py-1 dr-phone-meta text-xs font-bold text-[var(--dr-aqua)] transition-colors hover:bg-[var(--dr-aqua)]/25 cursor-pointer"
            >
              {pinLabel}
            </button>
          )}
        </div>
      </m.div>
    )}
  </AnimatePresence>,
  getUndoDock(),
);

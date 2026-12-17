import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { FluentEmoji } from '../../FluentEmoji';
import { CALM_REVEAL_EASE, useCalmDialReveal } from './useCalmDialReveal';

/** Reserve space while dragging to keep the dial stationary, with calm reveal pacing. */
export const HabitConflictSlot: React.FC<{
  dragging: boolean;
  message: string | null;
  softNote?: string | null;
  suggestionAr: string | null;
  onJump: () => void;
}> = ({ dragging, message, softNote = null, suggestionAr, onJump }) => {
  const reduced = useReducedMotion();
  const shown = useCalmDialReveal({ message, softNote, suggestionAr }, message ?? softNote ?? '', dragging);
  const keepOpen = dragging || Boolean(message || softNote) || Boolean(shown.message || shown.softNote);
  if (!keepOpen) return null;

  const yOffset = reduced ? 0 : -3;
  const transition = { duration: reduced ? 0 : 0.24, ease: CALM_REVEAL_EASE };

  return (
    <div className="min-h-[44px] w-full min-w-0 flex items-center justify-center lg:col-start-2 lg:row-start-2" aria-live="polite">
      <AnimatePresence initial={false} mode="wait">
        {shown.message ? (
          <m.div
            key={shown.message}
            initial={{ opacity: 0, y: yOffset }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: yOffset }}
            transition={transition}
            className="w-full min-w-0 flex items-center justify-center gap-2"
          >
            <p className="min-w-0 line-clamp-2 text-center text-[13px] leading-4 font-semibold text-[#f59e0b] sun:text-[var(--dr-warning-ink)]" title={shown.message}>
              <FluentEmoji emoji="⚠️" size={12} className="align-[-2px] me-1" />{shown.message}
            </p>
            {shown.suggestionAr && (
              <button
                type="button"
                onClick={onJump}
                className="dr-press dr-press--chip shrink-0 min-h-[44px] px-2.5 rounded-full border text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors duration-200 border-[#f59e0b88] bg-[#f59e0b1a] text-[#f59e0b] sun:border-[var(--dr-warning)]/50 sun:bg-[var(--dr-warning)]/10 sun:text-[var(--dr-warning-ink)]"
              >
                ← {shown.suggestionAr}
              </button>
            )}
          </m.div>
        ) : shown.softNote ? (
          <m.p
            key={shown.softNote}
            initial={{ opacity: 0, y: yOffset }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: yOffset }}
            transition={transition}
            className="min-w-0 line-clamp-2 text-center text-[13px] leading-4 text-[var(--text-muted)]"
            title={shown.softNote}
          >
            {shown.softNote}
          </m.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

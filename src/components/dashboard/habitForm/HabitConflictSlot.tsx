import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { CircleAlert } from 'lucide-react';
import { CALM_REVEAL_EASE, useCalmDialReveal } from './useCalmDialReveal';

type Shown = {
  message: string | null;
  whenAr: string | null;
  beforeAdhan: boolean;
  softNote: string | null;
  suggestionAr: string | null;
};

/**
 * Calm warning under the dial: why (the reason) and when (the habit's minutes inside the wall).
 * The slot grows and shrinks with height + opacity only; it stays open while dragging so the dial never moves.
 */
export const HabitConflictSlot: React.FC<{
  dragging: boolean;
  message: string | null;
  whenAr?: string | null;
  beforeAdhan?: boolean;
  softNote?: string | null;
  suggestionAr: string | null;
  onJump: () => void;
}> = ({ dragging, message, whenAr = null, beforeAdhan = false, softNote = null, suggestionAr, onJump }) => {
  const reduced = useReducedMotion();
  const key = `${message ?? softNote ?? ''}|${whenAr ?? ''}`;
  const shown = useCalmDialReveal<Shown>({ message, whenAr, beforeAdhan, softNote, suggestionAr }, key, dragging);
  const open = dragging || Boolean(shown.message || shown.softNote);
  const transition = { duration: reduced ? 0 : 0.24, ease: CALM_REVEAL_EASE };
  const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition };

  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.div
          key="slot"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={transition}
          className="w-full min-w-0 overflow-hidden lg:col-start-2 lg:row-start-2"
          aria-live="polite"
        >
          <div className="min-h-[44px] w-full min-w-0 flex items-center justify-center">
            <AnimatePresence initial={false} mode="wait">
              {shown.message ? (
                <m.div key={key} {...fade} className="w-full min-w-0 flex items-center justify-center gap-2">
                  <CircleAlert className="w-4 h-4 shrink-0 text-[var(--dr-warning)] sun:text-[var(--dr-warning-ink)]" aria-hidden="true" />
                  <div className="min-w-0 flex flex-col items-start gap-0.5">
                    <p className="min-w-0 line-clamp-3 dr-phone-meta text-[13px] leading-4 font-semibold text-[var(--dr-warning)] sun:text-[var(--dr-warning-ink)]" title={shown.message}>
                      {shown.message}
                    </p>
                    {shown.whenAr && (
                      <p className="min-w-0 dr-phone-meta text-[12px] leading-4 text-[var(--text-muted)]">
                        وقت التداخل {shown.whenAr}
                        {shown.beforeAdhan && ' · قبل الأذان'}
                      </p>
                    )}
                  </div>
                  {shown.suggestionAr && (
                    <button
                      type="button"
                      onClick={onJump}
                      className="dr-press dr-press--chip shrink-0 min-h-[44px] px-2.5 rounded-full border dr-phone-meta text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors duration-200 border-[#f59e0b88] bg-[#f59e0b1a] text-[#f59e0b] sun:border-[var(--dr-warning)]/50 sun:bg-[var(--dr-warning)]/10 sun:text-[var(--dr-warning-ink)]"
                    >
                      ← {shown.suggestionAr}
                    </button>
                  )}
                </m.div>
              ) : shown.softNote ? (
                <m.p
                  key={key}
                  {...fade}
                  className="min-w-0 line-clamp-3 text-center dr-phone-meta text-[13px] leading-4 text-[var(--text-muted)]"
                  title={shown.softNote}
                >
                  {shown.softNote}
                </m.p>
              ) : null}
            </AnimatePresence>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
};

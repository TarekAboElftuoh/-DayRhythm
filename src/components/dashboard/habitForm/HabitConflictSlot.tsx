import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { CircleAlert } from 'lucide-react';
import { TINTS } from './radialDialMath';
import { CALM_REVEAL_EASE, useCalmDialReveal } from './useCalmDialReveal';

type Shown = {
  message: string | null;
  whenAr: string | null;
  beforeAdhan: boolean;
  softNote: string | null;
  suggestionAr: string | null;
};

/** What the two outer colours of the dial mean. Gives its place to a warning when there is one. */
const DialLegend = ({ hasSun }: { hasSun: boolean }) => (
  <p className="flex items-center justify-center gap-5 text-xs text-[var(--text-muted)]">
    <span className="inline-flex items-center gap-2"><i aria-hidden="true" className="h-1 w-3.5 rounded-full bg-[var(--dr-aqua-secondary)]" />الصلاة</span>
    {hasSun && <span className="inline-flex items-center gap-2"><i aria-hidden="true" className="h-1 w-3.5 rounded-full" style={{ background: TINTS['sun-noon'] }} />الأشعة المفيدة</span>}
  </p>
);

/**
 * Calm line under the dial: why (the reason) and when (the habit's minutes inside the wall), or the legend.
 * The row is always there, so neither the dial nor the choices below it move when a warning comes or goes.
 */
export const HabitConflictSlot: React.FC<{
  dragging: boolean;
  message: string | null;
  whenAr?: string | null;
  beforeAdhan?: boolean;
  softNote?: string | null;
  suggestionAr: string | null;
  hasSun?: boolean;
  onJump: () => void;
}> = ({ dragging, hasSun = false, message, whenAr = null, beforeAdhan = false, softNote = null, suggestionAr, onJump }) => {
  const reduced = useReducedMotion();
  const key = `${message ?? softNote ?? ''}|${whenAr ?? ''}`;
  const shown = useCalmDialReveal<Shown>({ message, whenAr, beforeAdhan, softNote, suggestionAr }, key, dragging);
  const transition = { duration: reduced ? 0 : 0.24, ease: CALM_REVEAL_EASE };
  const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition };

  return (
    <div className="min-h-12 w-full min-w-0 flex items-center justify-center" aria-live="polite">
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
                className="dr-press shrink-0 min-h-[44px] px-2.5 rounded-xl border text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors duration-200 border-[#f59e0b88] bg-[#f59e0b1a] text-[#f59e0b] sun:border-[var(--dr-warning)]/50 sun:bg-[var(--dr-warning)]/10 sun:text-[var(--dr-warning-ink)]"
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
        ) : (
          <m.div key="legend" {...fade}><DialLegend hasSun={hasSun} /></m.div>
        )}
      </AnimatePresence>
    </div>
  );
};

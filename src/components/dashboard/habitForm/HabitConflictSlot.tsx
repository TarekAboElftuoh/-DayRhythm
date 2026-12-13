import React from 'react';
import { FluentEmoji } from '../../FluentEmoji';

/** Fixed height (44px mobile, 32px sm+), empty or not, so a warning never moves anything. */
export const HabitConflictSlot: React.FC<{
  message: string | null;
  suggestionAr: string | null;
  onJump: () => void;
}> = ({ message, suggestionAr, onJump }) => (
  <div className="min-h-[44px] sm:min-h-0 sm:h-8 w-full min-w-0 flex items-center justify-center gap-2 lg:col-start-2 lg:row-start-2" aria-live="polite">
    {message && (
      <>
        <p className="min-w-0 line-clamp-2 text-center text-[11px] leading-4 font-bold text-[#f59e0b] sun:text-[var(--dr-warning-ink)]" title={message}>
          <FluentEmoji emoji="⚠️" size={12} className="align-[-2px] me-1" />{message}
        </p>
        {suggestionAr && (
          <button
            type="button"
            onClick={onJump}
            className="dr-press dr-press--chip shrink-0 min-h-[44px] sm:min-h-0 sm:h-8 px-2.5 rounded-full border text-[11px] font-bold whitespace-nowrap cursor-pointer border-[#f59e0b88] bg-[#f59e0b1a] text-[#f59e0b] sun:border-[var(--dr-warning)]/50 sun:bg-[var(--dr-warning)]/10 sun:text-[var(--dr-warning-ink)]"
          >
            ← {suggestionAr}
          </button>
        )}
      </>
    )}
  </div>
);

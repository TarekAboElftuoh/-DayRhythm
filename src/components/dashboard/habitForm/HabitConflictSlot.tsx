import React from 'react';
import { FluentEmoji } from '../../FluentEmoji';

/** Reserve space while dragging to keep the dial stationary. */
export const HabitConflictSlot: React.FC<{
  dragging: boolean;
  message: string | null;
  suggestionAr: string | null;
  onJump: () => void;
}> = ({ dragging, message, suggestionAr, onJump }) => (!message && !dragging ? null :
  <div className="min-h-[44px] w-full min-w-0 flex items-center justify-center gap-2 lg:col-start-2 lg:row-start-2" aria-live="polite">
    {message && (
      <>
        <p className="min-w-0 line-clamp-2 text-center text-[13px] leading-4 font-semibold text-[#f59e0b] sun:text-[var(--dr-warning-ink)]" title={message}>
          <FluentEmoji emoji="⚠️" size={12} className="align-[-2px] me-1" />{message}
        </p>
        {suggestionAr && (
          <button
            type="button"
            onClick={onJump}
            className="dr-press dr-press--chip shrink-0 min-h-[44px] px-2.5 rounded-full border text-[13px] font-bold whitespace-nowrap cursor-pointer border-[#f59e0b88] bg-[#f59e0b1a] text-[#f59e0b] sun:border-[var(--dr-warning)]/50 sun:bg-[var(--dr-warning)]/10 sun:text-[var(--dr-warning-ink)]"
          >
            ← {suggestionAr}
          </button>
        )}
      </>
    )}
  </div>
);

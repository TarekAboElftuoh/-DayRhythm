import React from 'react';
import { Plus } from 'lucide-react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';

interface FreeGapSlotProps {
  gap: FreeWindow;
  topPx: number;
  heightPx: number;
  language: AppLanguage;
  /** Passes the gap and its on-screen top edge, so the zoom can keep that edge in place. */
  onSelectGap?: (gap: FreeWindow, topScreenY: number) => void;
}

export const FreeGapSlot: React.FC<FreeGapSlotProps> = ({
  gap,
  topPx,
  heightPx,
  language,
  onSelectGap,
}) => {
  const isMicro = heightPx < 30;
  const rangeText = `${formatMinutes12h(gap.startMin, language)} – ${formatMinutes12h(gap.endMin, language)}`;

  return (
    <button
      type="button"
      onClick={(e) => onSelectGap?.(gap, e.currentTarget.getBoundingClientRect().top)}
      style={{ top: `${topPx}px`, height: `${heightPx}px` }}
      aria-label={rangeText}
      className="group absolute inset-x-1 z-10 flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#7FFFD4]/25 bg-[#030908]/60 px-2 transition-colors hover:border-[#7FFFD4]/65 hover:bg-[#7FFFD4]/[0.07] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#7FFFD4] cursor-pointer overflow-hidden"
    >
      <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-[#7FFFD4]/15 text-[#7FFFD4] transition-transform group-hover:scale-110">
        <Plus className="h-2 w-2" />
      </span>
      <span
        className={`truncate font-mono-tabular font-medium text-zinc-500 group-hover:text-zinc-300 ${
          isMicro ? 'text-[9px]' : 'text-[10px]'
        }`}
      >
        {rangeText}
      </span>
    </button>
  );
};

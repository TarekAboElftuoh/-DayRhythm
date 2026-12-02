import React from 'react';
import { motion, type MotionValue } from 'framer-motion';
import { Plus } from 'lucide-react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';

interface FreeGapSlotProps {
  gap: FreeWindow;
  topPx: number;
  heightPx: number;
  language: AppLanguage;
  /** Tapping toggles the gap between compressed and expanded focus. */
  onSelectGap?: (gap: FreeWindow) => void;
  /** Stable key on the DOM node, so the grid can scroll to this gap after it expands. */
  dataGapKey?: string;
  expanded?: boolean;
  /** GPU scaleY MotionValue for the expanded focus gap (avoids 60fps React re-renders). */
  expandScaleY?: MotionValue<number>;
}

export const FreeGapSlot = React.memo(function FreeGapSlot({
  gap,
  topPx,
  heightPx,
  language,
  onSelectGap,
  dataGapKey,
  expanded = false,
  expandScaleY,
}: FreeGapSlotProps) {
  const isMicro = heightPx < 30;
  const rangeText = `${formatMinutes12h(gap.startMin, language)} – ${formatMinutes12h(gap.endMin, language)}`;
  const className = `group absolute inset-x-1 z-10 flex items-center justify-center gap-1.5 rounded-xl border px-2 transition-colors hover:border-[#7FFFD4]/65 hover:bg-[#7FFFD4]/[0.07] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#7FFFD4] cursor-pointer overflow-hidden ${
    expanded ? 'border-solid border-[#7FFFD4]/50 bg-[#030908]/80' : 'border-dashed border-[#7FFFD4]/25 bg-[#030908]/60'
  }`;
  const content = (
    <>
      <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-[#7FFFD4]/15 text-[var(--dr-aqua)] transition-transform group-hover:scale-110">
        <Plus strokeWidth={1.75} className="h-2 w-2" />
      </span>
      <span
        className={`truncate font-mono-tabular font-medium text-zinc-500 group-hover:text-zinc-300 ${
          isMicro ? 'text-xs' : 'text-xs'
        }`}
      >
        {rangeText}
      </span>
    </>
  );

  if (expandScaleY) {
    return (
      <motion.button
        type="button"
        data-gap-key={dataGapKey}
        onClick={() => onSelectGap?.(gap)}
        style={{ top: `${topPx}px`, height: `${heightPx}px`, scaleY: expandScaleY, transformOrigin: 'top' }}
        aria-label={rangeText}
        aria-expanded={expanded}
        className={className}
      >
        {content}
      </motion.button>
    );
  }

  return (
    <button
      type="button"
      data-gap-key={dataGapKey}
      onClick={() => onSelectGap?.(gap)}
      style={{ top: `${topPx}px`, height: `${heightPx}px` }}
      aria-label={rangeText}
      aria-expanded={expanded}
      className={className}
    >
      {content}
    </button>
  );
});

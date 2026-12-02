import React from 'react';
import { m, type MotionValue } from 'framer-motion';
import { Plus } from 'lucide-react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';

interface FreeGapSlotProps {
  gap: FreeWindow;
  topPx: number;
  heightPx: number;
  language: AppLanguage;
  /** Number of collapsed system micro-events inside this compressed gap. */
  systemCount?: number;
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
  systemCount = 0,
  onSelectGap,
  dataGapKey,
  expanded = false,
  expandScaleY,
}: FreeGapSlotProps) {
  const rangeText = `${formatMinutes12h(gap.startMin, language)} – ${formatMinutes12h(gap.endMin, language)}`;
  const className = `group absolute inset-x-1 z-10 flex items-center justify-center gap-1.5 rounded-xl border px-2 transition-colors hover:border-[#7FFFD4]/65 hover:bg-[#7FFFD4]/[0.07] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#7FFFD4] cursor-pointer overflow-hidden ${
    expanded ? 'border-solid border-[#7FFFD4]/50 bg-[#030908]/80' : 'border-dashed border-[#7FFFD4]/20 bg-[#000000]'
  }`;
  const content = (
    <>
      <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-[#7FFFD4]/15 text-[var(--dr-aqua)] transition-transform group-hover:scale-110">
        <Plus strokeWidth={1.75} className="h-2 w-2" />
      </span>
      <span className="truncate font-mono-tabular font-digits text-xs font-medium text-zinc-400 group-hover:text-zinc-200">
        {rangeText}
      </span>
      {!expanded && systemCount > 0 && (
        <span className="shrink-0 whitespace-nowrap rounded-full border border-dashed border-teal-400/35 bg-[#060E0C] px-1.5 py-0.5 font-digits text-[11px] font-medium text-teal-300">
          {language === 'ar' ? `• ${systemCount} مواعيد نظام` : `• ${systemCount} system`}
        </span>
      )}
    </>
  );

  if (expandScaleY) {
    return (
      <m.button
        type="button"
        data-gap-key={dataGapKey}
        onClick={() => onSelectGap?.(gap)}
        style={{ top: `${topPx}px`, height: `${heightPx}px`, scaleY: expandScaleY, transformOrigin: 'top' }}
        aria-label={rangeText}
        aria-expanded={expanded}
        className={className}
      >
        {content}
      </m.button>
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

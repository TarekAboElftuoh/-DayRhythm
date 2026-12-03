import React from 'react';
import { m } from 'framer-motion';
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
  /** Tapping a compressed gap expands it; tapping an expanded gap creates at the tapped 5-min Y. */
  onSelectGap?: (gap: FreeWindow) => void;
  /** Stable key on the DOM node, so the grid can scroll to this gap after it expands. */
  dataGapKey?: string;
  expanded?: boolean;
  /** A past gap folded into a slim strip; tapping it unfolds through onSelectGap. */
  folded?: boolean;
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
  folded = false,
}: FreeGapSlotProps) {
  const rangeText = `${formatMinutes12h(gap.startMin, language)} – ${formatMinutes12h(gap.endMin, language)}`;
  const className = `group absolute inset-x-1 z-10 flex items-center justify-center gap-1.5 rounded-xl border px-2 transition-colors hover:border-[#7FFFD4]/65 hover:bg-[#7FFFD4]/[0.07] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#7FFFD4] cursor-pointer overflow-hidden ${
    expanded ? 'border-solid border-[#7FFFD4]/50 bg-[#030908]/80' : 'border-dashed border-[#7FFFD4]/20 bg-[#000000]'
  }`;

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!onSelectGap) return;
    if (!expanded) {
      onSelectGap(gap);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = rect.height > 0 ? Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)) : 0;
    const rawMin = gap.startMin + ratio * (gap.endMin - gap.startMin);
    const maxStart = Math.max(gap.startMin, gap.endMin - 5);
    const snappedStart = Math.max(gap.startMin, Math.min(maxStart, Math.round(rawMin / 5) * 5));
    const availableDur = Math.max(5, gap.endMin - snappedStart);
    onSelectGap({
      ...gap,
      startMin: snappedStart,
      durationMin: availableDur,
    });
  };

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
          {language === 'ar'
            ? systemCount === 1
              ? '• موعد نظام'
              : `• ${systemCount} مواعيد نظام`
            : `• ${systemCount} system`}
        </span>
      )}
    </>
  );

  if (folded) {
    return (
      <button
        type="button"
        onClick={handleClick}
        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
        aria-label={rangeText}
        aria-expanded={false}
        className="absolute inset-x-1 z-10 rounded-md border border-dashed border-white/10 bg-white/[0.03] hover:border-[#7FFFD4]/65 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#7FFFD4] cursor-pointer"
      />
    );
  }

  if (expanded) {
    return (
      <m.button
        type="button"
        data-gap-key={dataGapKey}
        onClick={handleClick}
        initial={{ opacity: 0.45 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
        aria-label={language === 'ar' ? `إضافة موعد في ${rangeText}` : `Add block in ${rangeText}`}
        aria-expanded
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
      onClick={handleClick}
      style={{ top: `${topPx}px`, height: `${heightPx}px` }}
      aria-label={rangeText}
      aria-expanded={false}
      className={className}
    >
      {content}
    </button>
  );
});

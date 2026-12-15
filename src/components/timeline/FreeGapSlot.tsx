import React from 'react';
import { m, useReducedMotion } from 'framer-motion';
import { Plus } from 'lucide-react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { freeGapLabel } from './timeGridLayout';

export interface GapTapInfo {
  clientY: number;
  detail: number;
}

/** Height of the stacked label block, so the active window's offset never pushes it out. */
export const STACKED_CONTENT_PX = 52;

/**
 * Computes the tapped/activated slot inside an expanded free gap.
 * For an active (in-progress) period, clamps the start to `nowMin` so only remaining
 * time is offered on both touch and keyboard activation (including < 5 min remaining).
 */
export function resolveExpandedGapSelection(
  gap: FreeWindow,
  heightPx: number,
  offsetY: number,
  isKeyboard: boolean,
  nowMin?: number
): FreeWindow {
  const isActive = nowMin !== undefined && nowMin >= gap.startMin && nowMin < gap.endMin;
  const minStart = isActive ? nowMin : gap.startMin;
  const ratio = !isKeyboard && heightPx > 0 ? Math.max(0, Math.min(1, offsetY / heightPx)) : 0;
  const rawMin = isKeyboard ? minStart : Math.max(minStart, gap.startMin + ratio * (gap.endMin - gap.startMin));
  const remaining = gap.endMin - minStart;
  const snappedStart = remaining < 5
    ? minStart
    : Math.max(minStart, Math.min(gap.endMin - 5, Math.round(rawMin / 5) * 5));
  return {
    ...gap,
    startMin: snappedStart,
    durationMin: Math.max(1, gap.endMin - snappedStart),
  };
}

interface FreeGapSlotProps {
  gap: FreeWindow;
  topPx: number;
  heightPx: number;
  language: AppLanguage;
  /** Number of collapsed system micro-events inside this compressed gap. */
  systemCount?: number;
  /** Tapping a compressed gap expands it; tapping an expanded gap creates at the tapped 5-min Y. */
  onSelectGap?: (gap: FreeWindow, tap?: GapTapInfo) => void;
  /** Stable key on the DOM node, so the grid can scroll to this gap after it expands. */
  dataGapKey?: string;
  expanded?: boolean;
  /** A past gap folded into a slim strip; tapping it unfolds through onSelectGap. */
  folded?: boolean;
  /** True when another folded gap touches this slot's top edge. */
  adjacentFoldedTop?: boolean;
  /** True when another folded gap touches this slot's bottom edge. */
  adjacentFoldedBottom?: boolean;
  /** Px the label is pushed down to clear the now line and overlay pills. */
  labelOffsetPx?: number;
  /** Set only on the window holding now. */
  nowMin?: number;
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
  adjacentFoldedTop = false,
  adjacentFoldedBottom = false,
  labelOffsetPx = 0,
  nowMin,
}: FreeGapSlotProps) {
  const reducedMotion = useReducedMotion();
  const isActive = nowMin !== undefined && nowMin >= gap.startMin && nowMin < gap.endMin;
  const displayStartMin = expanded && isActive ? nowMin : gap.startMin;
  const rangeText = `${formatMinutes12h(displayStartMin, language)} – ${formatMinutes12h(gap.endMin, language)}`;
  const label = freeGapLabel(gap, language, nowMin);
  const stacked = heightPx >= STACKED_CONTENT_PX + labelOffsetPx;
  const offsetPx = stacked ? labelOffsetPx : labelOffsetPx || (heightPx - 20) / 2;
  // Pills or the now line may leave no clear room: hide the label rather than overprint them.
  const labelFits = offsetPx + (stacked ? STACKED_CONTENT_PX : 20) <= heightPx;
  const className = `dr-press dr-press--card group absolute inset-x-1 z-10 flex justify-between gap-2 overflow-hidden border bg-well px-3 text-start transition-colors hover:border-[var(--dr-aqua)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] cursor-pointer ${
    stacked ? 'items-start rounded-2xl' : 'items-start rounded-lg'
  } ${expanded ? 'border-solid border-[var(--dr-aqua)]/50' : 'border-dashed border-hairline'}`;

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!onSelectGap) return;
    const tap: GapTapInfo = { clientY: e.clientY, detail: e.detail };
    if (!expanded) {
      onSelectGap(gap, tap);
      return;
    }
    // The label ignores pointer events, so offsetY is relative to the slot's padding edge.
    const isKeyboard = e.detail === 0;
    const offsetY = isKeyboard ? 0 : e.nativeEvent.offsetY + 1; // Include the 1px top border.
    onSelectGap(resolveExpandedGapSelection(gap, heightPx, offsetY, isKeyboard, nowMin), tap);
  };

  const content = (
    <>
      <span
        style={offsetPx ? { marginTop: `${offsetPx}px` } : undefined}
        className={`pointer-events-none flex min-w-0 ${stacked ? 'flex-col gap-0.5 pt-1.5' : 'items-center gap-2'} ${labelFits ? '' : 'invisible'}`}
      >
        <span className={`truncate font-digits font-semibold text-[var(--dr-aqua)]/85 ${stacked ? 'text-[13px] leading-5' : 'text-xs leading-4'}`}>
          {label}
        </span>
        {stacked && (
          <span className="truncate font-mono-tabular font-digits text-[11px] leading-4 text-[var(--text-muted)]">{rangeText}</span>
        )}
      </span>
      <span
        style={offsetPx ? { marginTop: `${offsetPx}px` } : undefined}
        className={`pointer-events-none flex shrink-0 items-center gap-1.5 ${labelFits ? '' : 'invisible'} ${stacked ? 'pt-2' : ''}`}
      >
        {stacked && !expanded && systemCount > 0 && (
          <span className="whitespace-nowrap font-digits text-[11px] font-medium text-[var(--text-muted)]">
            {language === 'ar'
              ? systemCount === 1
                ? '• موعد نظام'
                : `• ${systemCount} مواعيد نظام`
              : `• ${systemCount} system`}
          </span>
        )}
        <span
          className={`flex items-center justify-center rounded-full border border-[var(--dr-aqua)]/30 text-[var(--dr-aqua)] transition-colors group-hover:bg-[var(--dr-aqua)]/15 ${
            stacked ? 'h-7 w-7' : 'h-3.5 w-3.5'
          }`}
        >
          <Plus strokeWidth={1.75} className={stacked ? 'h-4 w-4' : 'h-2.5 w-2.5'} aria-hidden="true" />
        </span>
      </span>
    </>
  );

  if (folded) {
    const foldedEdge = [
      adjacentFoldedTop ? 'rounded-t-none border-t-0' : 'rounded-t-lg',
      adjacentFoldedBottom ? 'rounded-b-none border-b-0' : 'rounded-b-lg',
    ].join(' ');
    return (
      <button
        type="button"
        onClick={handleClick}
        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
        aria-label={rangeText}
        aria-expanded={false}
        className={`dr-press dr-press--flat group absolute inset-x-1 z-10 flex items-stretch ${
          adjacentFoldedTop ? 'pt-0' : 'pt-0.5'
        } ${adjacentFoldedBottom ? 'pb-0' : 'pb-0.5'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] cursor-pointer`}
      >
        <span
          aria-hidden="true"
          className={`flex flex-1 items-center border border-dashed border-[var(--border-locked)] bg-well/40 px-3 transition-colors group-hover:border-[var(--dr-aqua)]/50 ${foldedEdge}`}
        >
          <span className="h-px flex-1 bg-[var(--border-locked)] opacity-60 transition-colors group-hover:bg-[var(--dr-aqua)]/50" />
        </span>
      </button>
    );
  }

  if (expanded) {
    return (
      <m.button
        type="button"
        data-gap-key={dataGapKey}
        onClick={handleClick}
        initial={reducedMotion ? false : { opacity: 0.55 }}
        animate={{ opacity: 1 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.19, ease: 'easeOut' }}
        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
        aria-label={language === 'ar' ? `إضافة موعد في ${rangeText}، ${label}` : `Add block in ${rangeText}, ${label}`}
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
      aria-label={`${label}، ${rangeText}`}
      aria-expanded={false}
      className={className}
    >
      {content}
    </button>
  );
});

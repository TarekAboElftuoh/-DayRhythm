import React from 'react';
import { m, useReducedMotion } from 'framer-motion';
import { Plus } from 'lucide-react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { TimeRange } from '../ui/TimeText';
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
  const hitArea = heightPx < 44 ? "before:absolute before:inset-x-0 before:top-1/2 before:-translate-y-1/2 before:h-[44px] before:content-['']" : 'overflow-hidden';
  const className = `${hitArea} dr-press absolute inset-x-1 z-10 flex justify-between gap-2 border bg-well px-3 text-start text-[var(--text-muted)] transition-colors motion-reduce:transition-none active:text-[var(--dr-aqua)] active:border-[var(--dr-aqua)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current cursor-pointer ${
    stacked ? 'items-start rounded-2xl' : 'items-start rounded-lg'
  } ${expanded ? 'border-solid border-[var(--text-muted)]/50' : 'border-transparent'}`;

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
        <span className={`truncate font-digits ${expanded ? 'font-semibold text-[var(--dr-ink-on-wash)]' : 'font-medium text-[var(--text-muted)]'} ${stacked ? 'text-xs leading-5' : 'text-[11px] leading-4'}`}>
          {label}
        </span>
        {stacked && (
          <span style={{ top: offsetPx + 28 }} className="absolute end-3 truncate font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] leading-4 text-[var(--text-muted)]"><TimeRange from={formatMinutes12h(displayStartMin, language)} to={formatMinutes12h(gap.endMin, language)} /></span>
        )}
      </span>
      {!stacked && !expanded && labelFits && (
        <span aria-hidden="true" style={{ marginTop: `${offsetPx + 9}px` }} className="pointer-events-none flex-1 border-t border-dashed border-hairline" />
      )}
      <span
        style={offsetPx ? { marginTop: `${offsetPx}px` } : undefined}
        className={`pointer-events-none flex shrink-0 items-center gap-1.5 ${labelFits ? '' : 'invisible'} ${stacked ? 'pt-2' : ''}`}
      >
        {stacked && !expanded && systemCount > 0 && (
          <span className="whitespace-nowrap font-digits dr-phone-micro text-[11px] font-medium text-[var(--text-muted)]">
            {language === 'ar'
              ? systemCount === 1
                ? '• موعد نظام'
                : `• ${systemCount} مواعيد نظام`
              : `• ${systemCount} system`}
          </span>
        )}
        <span className={stacked || expanded ? '' : 'rounded-md border border-hairline p-px'}><Plus strokeWidth={1.75} className={stacked || expanded ? 'size-4' : 'size-3.5'} aria-hidden="true" /></span>
      </span>
    </>
  );

  // One m.button for expanded and collapsed, so toggling never remounts it and keyboard focus survives.
  return (
    <m.button
      type="button"
      data-gap-key={dataGapKey}
      onClick={handleClick}
      initial={reducedMotion || !expanded ? false : { opacity: 0.55 }}
      animate={{ opacity: 1 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.19, ease: 'easeOut' }}
      style={{ top: `${topPx}px`, height: `${heightPx}px` }}
      aria-label={expanded
        ? language === 'ar' ? `إضافة موعد في ${rangeText}، ${label}` : `Add block in ${rangeText}, ${label}`
        : `${label}، ${rangeText}`}
      aria-expanded={expanded}
      className={className}
    >
      {content}
    </m.button>
  );
});

import React from 'react';
import { Check } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import {
  formatDurationAr,
  type DayTimelineLockedBlock,
  type DayTimelinePlacedItem,
} from '../../engines/lifeRhythmEngine';
import type { BackgroundGridItem } from './types';
import { columnStyle, DOCKED_PILL_PX, type ColumnSlot } from './timelineColumns';
import { BackgroundTimeBlockCard, LockedTimeBlockCard } from './TimeBlockStaticCards';

/** A system pill docked inside a user card (envelop case). Positioned relative to the card. */
export interface DockedSystemView {
  key: string;
  item: BackgroundGridItem;
  relTopPx: number;
  isNow: boolean;
}

const DOCKED_PILL_WIDTH_PX = 56;
/** Left-side room kept clear on the host card: pill width + inset + breathing gap. */
const DOCKED_RESERVE_PX = DOCKED_PILL_WIDTH_PX + 3 + 6;

type TimeBlockCardProps =
  | {
      variant: 'locked';
      block: DayTimelineLockedBlock;
      /** Lane slot when adjacent anchors overlap; a lane (cols > 1) renders one compact line. */
      slot?: ColumnSlot;
      topPx: number;
      heightPx: number;
      language: AppLanguage;
      isNow: boolean;
    }
  | {
      variant: 'background';
      slot?: ColumnSlot;
      item: BackgroundGridItem;
      topPx: number;
      heightPx: number;
      language: AppLanguage;
      isNow: boolean;
    }
  | {
      variant: 'active';
      slot?: ColumnSlot;
      item: DayTimelinePlacedItem;
      topPx: number;
      heightPx: number;
      language: AppLanguage;
      isNow: boolean;
      isDragging?: boolean;
      /** System pills docked inside this card; they take no lane and never shrink the card. */
      dockedSystems?: DockedSystemView[];
      onSelect?: (item: DayTimelinePlacedItem) => void;
      onMovePointerDown?: (
        e: React.PointerEvent<HTMLElement>,
        item: DayTimelinePlacedItem,
        fromHandle?: boolean
      ) => void;
      onResizePointerDown?: (e: React.PointerEvent<HTMLElement>, item: DayTimelinePlacedItem) => void;
      onPointerMove?: (e: React.PointerEvent<HTMLElement>) => void;
      onPointerEnd?: (e: React.PointerEvent<HTMLElement>) => void;
    };

export const TimeBlockCard = React.memo(function TimeBlockCard(props: TimeBlockCardProps) {
  const { topPx, heightPx, language, isNow } = props;
  const isTiny = heightPx < 34;
  const isCompact = heightPx < 54;
  // Micro tier for 5–25 min slices (below the 30-min card). Leaves isTiny thresholds untouched.
  const isMicro = heightPx < 30;
  // Pill tier for 5–19 min slices: a single row, fully rounded. Under 12px the label is dropped
  // rather than clipped, so the bar stays readable without spilling text into neighbours.
  const isPill = heightPx < 20;
  const showText = heightPx >= 12;

  if (props.variant === 'locked') {
    return (
      <LockedTimeBlockCard
        block={props.block}
        slot={props.slot}
        topPx={topPx}
        heightPx={heightPx}
        language={language}
        isNow={isNow}
      />
    );
  }

  if (props.variant === 'background') {
    return (
      <BackgroundTimeBlockCard
        slot={props.slot}
        item={props.item}
        topPx={topPx}
        language={language}
        isNow={isNow}
      />
    );
  }

  const { item, isDragging, dockedSystems, onSelect, onMovePointerDown, onResizePointerDown, onPointerMove, onPointerEnd } = props;
  const rangeText = `${formatMinutes12h(item.startMin, language)} – ${formatMinutes12h(item.endMin, language)}`;
  const hasDocked = (dockedSystems?.length ?? 0) > 0;

  return (
    // Plain positioned box, like the locked and background cards. A Framer `layout` projection
    // applies transforms from a stale box and caused the drift/shift when zoom or lanes changed.
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect?.(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(item);
        }
      }}
      onPointerDown={(e) => onMovePointerDown?.(e, item)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        maxHeight: `${heightPx}px`,
        ...columnStyle(props.slot),
        // Docked pill sits on the trailing (left, RTL) edge: keep that side clear of text and badge.
        ...(hasDocked ? { paddingInlineEnd: `${DOCKED_RESERVE_PX}px` } : {}),
      }}
      aria-label={`${item.title} (${rangeText})`}
      className={`group absolute z-30 flex flex-col justify-center ${isPill ? 'rounded-full' : 'rounded-xl'} border border-r-[3px] border-r-[#7FFFD4] bg-[#060E0C] ${isMicro ? 'ps-1.5 pe-[calc(0.375rem_+_2px)]' : isTiny ? 'ps-2 pe-[calc(0.5rem_+_2px)]' : 'ps-2.5 pe-[calc(0.625rem_+_2px)]'} text-right transition-colors overflow-hidden cursor-grab active:cursor-grabbing select-none hover:bg-[#091613] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#7FFFD4] ${
        isNow
          ? 'border-[#7FFFD4]/60'
          : 'border-[#7FFFD4]/25'
      } ${isDragging ? 'opacity-30' : item.completed ? 'opacity-55' : ''}`}
    >
      <div className={`flex items-center justify-between gap-2 min-w-0 w-full ${isTiny ? 'h-full' : ''}`}>
        <div className="flex items-center gap-1 min-w-0">
          <div
            role="button"
            tabIndex={-1}
            aria-label={language === 'ar' ? 'سحب لتحريك الموعد' : 'Drag to move'}
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => { e.stopPropagation(); onMovePointerDown?.(e, item, true); }}
            onPointerMove={(e) => { e.stopPropagation(); onPointerMove?.(e); }}
            onPointerUp={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
            onPointerCancel={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
            onTouchMove={(e) => { e.stopPropagation(); e.preventDefault(); }}
            onClick={(e) => e.stopPropagation()}
            className={`relative touch-none cursor-grab active:cursor-grabbing shrink-0 ${isMicro ? 'min-w-[18px]' : 'min-w-[28px]'} self-stretch flex items-center justify-center after:content-[''] after:absolute after:-inset-2`}
          >
            <span
              aria-hidden="true"
              className={`w-[3px] ${isTiny ? 'h-3' : 'h-4'} rounded-full transition-colors ${
                isDragging
                  ? 'bg-[var(--dr-aqua)]'
                  : 'bg-zinc-500/45 group-hover:bg-[#7FFFD4]/70'
              }`}
            />
          </div>
          {showText && (
            <>
              <span className="text-xs leading-none shrink-0" aria-hidden="true">
                {item.emoji}
              </span>
              <span
                className={`truncate ${isPill ? 'text-[10px] leading-none' : 'text-xs'} font-semibold ${
                  item.completed ? 'line-through text-zinc-400' : 'text-zinc-100'
                }`}
              >
                {item.title}
              </span>
              {item.completed && (
                <Check strokeWidth={1.75} className="h-3 w-3 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              )}
            </>
          )}
        </div>

        {/* Micro mode (very short slices): single row keeps the start time, drops the range line. */}
        {isTiny && !isMicro && (
          <span className="shrink-0 font-mono-tabular text-xs leading-none text-zinc-400">
            {formatMinutes12h(item.startMin, language)}
          </span>
        )}
        {showText && !isPill && (
          <span
            className={`shrink-0 rounded-full border border-[#7FFFD4]/30 bg-[#7FFFD4]/10 font-mono-tabular font-semibold text-[var(--dr-aqua)] ${
              isMicro ? 'px-1 text-xs leading-3' : isTiny ? 'px-1.5 text-xs leading-3' : 'px-2 py-px text-xs leading-4'
            }`}
          >
            {formatDurationAr(item.durationMin)}
          </span>
        )}
      </div>

      {!isCompact && (
        <div className="mt-0.5 flex items-center justify-between gap-2 w-full text-xs text-zinc-400">
          <span className="font-mono-tabular truncate">{rangeText}</span>
          {!isCompact && item.subtitleAr && (
            <span className="truncate text-[#7FFFD4]/70">{item.subtitleAr}</span>
          )}
        </div>
      )}

      <div
        role="separator"
        aria-label={language === 'ar' ? 'تغيير المدة' : 'Resize duration'}
        onPointerDown={(e) => { e.stopPropagation(); onResizePointerDown?.(e, item); }}
        onPointerMove={(e) => { e.stopPropagation(); onPointerMove?.(e); }}
        onPointerUp={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
        onPointerCancel={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
        onTouchMove={(e) => { e.stopPropagation(); e.preventDefault(); }}
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-2 bottom-0 ${isTiny ? 'h-1.5' : 'h-2.5'} cursor-ns-resize touch-none flex items-end justify-center pb-0.5 after:content-[''] after:absolute after:-inset-2`}
      >
        <span className="h-0.5 w-8 rounded-full bg-[#7FFFD4]/30 group-hover:bg-[#7FFFD4]/80 transition-colors" />
      </div>

      {/* Docked system pills: inset on the trailing edge, border of the host stays continuous. */}
      {dockedSystems?.map((d) => (
        <div
          key={d.key}
          aria-label={`${d.item.title} (${formatMinutes12h(d.item.startMin, language)} – ${formatMinutes12h(d.item.endMin, language)})`}
          style={{
            top: `${d.relTopPx}px`,
            height: `${DOCKED_PILL_PX}px`,
            width: `${DOCKED_PILL_WIDTH_PX}px`,
            insetInlineEnd: '3px',
            borderTopLeftRadius: '10px',
            borderBottomLeftRadius: '10px',
            borderTopRightRadius: '4px',
            borderBottomRightRadius: '4px',
          }}
          className={`pointer-events-none select-none absolute z-10 flex items-center justify-center gap-1 border border-dashed bg-black/80 px-1 opacity-80 ${
            d.isNow ? 'border-teal-300/35' : 'border-teal-900/70'
          }`}
        >
          <span className="text-xs leading-none shrink-0" aria-hidden="true">
            {d.item.emoji}
          </span>
          <span className="font-mono-tabular text-xs leading-none text-zinc-400 truncate">
            {formatMinutes12h(d.item.startMin, language)}
          </span>
        </div>
      ))}
    </div>
  );
});

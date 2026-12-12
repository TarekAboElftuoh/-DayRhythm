import React, { useEffect, useRef, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr, type DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { FluentEmoji } from '../FluentEmoji';
import { CardGrip } from './CardGrip';
import { DockedSystemPills, DOCKED_RESERVE_PX, type DockedSystemView } from './DockedSystemPills';
import { cardHitZones, isCoarsePointer, isInRect, resizeHitPx } from './cardHitZones';
import { abutStyle, columnStyle, type ColumnSlot } from './timelineColumns';
import { KindGlyph, KIND_MARKS, KIND_SURFACE } from './kindMark';

export type { DockedSystemView } from './DockedSystemPills';

/** "09:00–09:20 ص": the period is written once when both ends share it. */
function compactRange(startMin: number, endMin: number, language: AppLanguage): string {
  const start = formatMinutes12h(startMin, language);
  if (endMin <= startMin) return start;
  const end = formatMinutes12h(endMin, language);
  const [clock, period] = start.split(' ');
  return `${end.endsWith(` ${period}`) ? clock : start}–${end}`;
}

/** "9:00–9:20": no periods or leading zeros, so a half-width phone pill keeps room for its title. */
const tightRange = (range: string): string => range.replace(/ (ص|م|AM|PM)/g, '').replace(/\b0(?=\d:)/g, '');

export interface ActiveTimeBlockCardProps {
  slot?: ColumnSlot;
  item: DayTimelinePlacedItem;
  topPx: number;
  heightPx: number;
  language: AppLanguage;
  isNow: boolean;
  isDragging?: boolean;
  /** Live displacement preview; defined (0 included) only while a sibling card is being dragged. */
  shiftPx?: number;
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
}

export const ActiveTimeBlockCard = React.memo(function ActiveTimeBlockCard({
  slot,
  item,
  topPx,
  heightPx,
  language,
  isNow,
  isDragging,
  shiftPx,
  dockedSystems,
  onSelect,
  onMovePointerDown,
  onResizePointerDown,
  onPointerMove,
  onPointerEnd,
}: ActiveTimeBlockCardProps) {
  const isTiny = heightPx < 34;
  const isCompact = heightPx < 54;
  // Micro tier for 5–25 min slices (below the 30-min card). Leaves isTiny thresholds untouched.
  const isMicro = heightPx < 30;
  // Pill tier (the 20px floor of <15-min slices): one fully rounded 10px row.
  const isPill = heightPx <= 20;
  const movable = Boolean(onMovePointerDown);
  // Three side by side: on phones only the title stays (two lines when the card is tall enough).
  const narrow = (slot?.cols ?? 1) >= 3;
  // Render-time only: an event title often opens with the emoji already drawn beside it.
  const title = item.kind === 'event' ? splitLeadingEmoji(item.title, '').cleanTitle || item.title : item.title;
  const dense = narrow ? 'max-sm:hidden' : '';
  const denseTitle = narrow ? `max-sm:text-[10px] ${isTiny ? '' : 'max-sm:whitespace-normal max-sm:line-clamp-2 max-sm:leading-tight'}` : '';
  const surface = KIND_SURFACE[item.kind];
  const rangeText = `${formatMinutes12h(item.startMin, language)} – ${formatMinutes12h(item.endMin, language)}`;
  const hasDocked = (dockedSystems?.length ?? 0) > 0;
  const coarse = isCoarsePointer();
  const cardRef = useRef<HTMLDivElement>(null);
  const [widthPx, setWidthPx] = useState(0);
  // Only touch layout depends on the card width (the grip needs a wide card).
  useEffect(() => {
    const el = cardRef.current;
    if (!coarse || !el || typeof ResizeObserver === 'undefined') return undefined;
    const obs = new ResizeObserver(([entry]) => {
      if (entry) setWidthPx(entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width);
    });
    obs.observe(el, { box: 'border-box' });
    return () => obs.disconnect();
  }, [coarse]);
  const zones = cardHitZones({ heightPx, widthPx, coarse });
  const resizeTouchPx = resizeHitPx({ heightPx, coarse, resizePx: zones.resizePx });
  const resizeHitStyle: React.CSSProperties & { '--resize-hit-h': string } = {
    '--resize-hit-h': `${zones.resizePx}px`,
    ...(coarse ? { height: `${zones.resizePx}px` } : {}),
  };
  // Chrome's touch slop can hand a body press to the grip or strip: check where the finger really is.
  const outsideStrip = (e: React.PointerEvent<HTMLElement>): boolean => {
    const r = cardRef.current?.getBoundingClientRect();
    return e.pointerType !== 'mouse' && Boolean(r) && !isInRect(e.clientX, e.clientY, { left: r!.left, right: r!.right, top: r!.bottom - resizeTouchPx, bottom: r!.bottom });
  };
  // One border colour at a time: a clash outranks "now", which outranks the kind.
  const borderClass = item.taskClash ? 'border-amber-400/70' : isNow ? 'border-[var(--dr-aqua)]/60' : `${surface.borderClass} hover:border-[var(--dr-aqua)]/50`;
  // Pills with three lanes keep glyph + title only; every other single row also carries range and duration.
  const showMeta = !(isPill && narrow);
  const halfPill = isPill && (slot?.cols ?? 1) === 2;
  // Two side by side on a phone: a titled row has no room for the range too, so the duration stays alone.
  const rangeDense = !isPill && (slot?.cols ?? 1) === 2 ? 'max-sm:hidden' : dense;

  return (
    // Plain positioned box, like the locked and background cards. A Framer `layout` projection
    // applies transforms from a stale box and caused the drift/shift when zoom or lanes changed.
    <div
      ref={cardRef}
      role={movable ? 'button' : undefined}
      tabIndex={movable ? 0 : undefined}
      onClick={() => onSelect?.(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(item);
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => onMovePointerDown?.(e, item)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        maxHeight: `${heightPx}px`,
        touchAction: isDragging ? 'none' : 'pan-y',
        transform: shiftPx ? `translateY(${shiftPx}px)` : undefined,
        ...columnStyle(slot),
        ...abutStyle(slot),
        // Docked pill sits on the trailing (left, RTL) edge: keep that side clear of text and badge.
        ...(hasDocked ? { paddingInlineEnd: `${DOCKED_RESERVE_PX}px` } : {}),
      }}
      aria-label={`${title} (${rangeText})`}
      className={`group absolute z-30 flex flex-col justify-center ${isPill ? 'rounded-full' : 'rounded-xl'} border ${surface.bgClass} ${isMicro ? 'py-0 ps-2.5 pe-2' : isTiny ? 'ps-3 pe-2' : 'ps-3 pe-2.5'} text-right ${narrow ? 'max-sm:ps-2 max-sm:pe-0.5' : halfPill ? 'max-sm:ps-2.5 max-sm:pe-1' : ''} ${shiftPx === undefined ? 'transition-colors' : 'transition-[transform,background-color,border-color] duration-150'} overflow-hidden ${movable ? 'cursor-grab active:cursor-grabbing' : ''} select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)] ${borderClass} ${isDragging ? 'opacity-30' : item.completed ? 'opacity-55' : ''}`}
    >
      {surface.bar && <span aria-hidden="true" style={surface.bar.style} className={`pointer-events-none absolute inset-y-1 start-1 w-[3px] rounded-full ${surface.bar.className}`} />}
      <div className={`flex items-center justify-between gap-2 min-w-0 w-full ${halfPill ? 'max-sm:gap-1' : ''} ${isMicro ? 'h-full leading-none' : isTiny ? 'h-full' : ''}`}>
        <div className="flex items-center gap-1 min-w-0 flex-1">
          {movable && zones.gripPx > 0 && (
            <CardGrip
              language={language} coarse={coarse} isMicro={isMicro} isTiny={isTiny} isDragging={isDragging}
              onStart={(e) => onMovePointerDown?.(e, item, true)} onPointerMove={onPointerMove} onPointerEnd={onPointerEnd}
            />
          )}
          <KindGlyph kind={item.kind} completed={item.completed} />
          {!isMicro && !narrow && item.emoji && (
            <FluentEmoji emoji={item.emoji} size={13} className="shrink-0" />
          )}
          <span
            aria-label={`${KIND_MARKS[item.kind].labelAr}: ${title}`}
            className={`truncate min-w-0 ${isPill ? 'flex-1 text-[10px] leading-tight' : isMicro ? 'text-[11px] leading-none' : 'text-xs'} ${denseTitle} font-semibold ${
              item.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
            }`}
          >
            <bdi>{title}</bdi>
          </span>
          {item.completed && item.kind !== 'task' && (
            <Check strokeWidth={1.75} className="h-3 w-3 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
          )}
          {item.habit?.lockMerge && <Lock strokeWidth={1.75} role="img" aria-label="لا يسمح بالتداخل" className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />}
        </div>

        {isCompact && showMeta && (
          <bdi dir="ltr" className={`${rangeDense} font-mono-tabular font-digits shrink-0 text-[10px] leading-none text-[var(--text-muted)]`}>
            {halfPill ? (
              <>
                <span className="max-sm:hidden">{compactRange(item.startMin, item.endMin, language)}</span>
                <span className="sm:hidden">{tightRange(compactRange(item.startMin, item.endMin, language))}</span>
              </>
            ) : compactRange(item.startMin, item.endMin, language)}
          </bdi>
        )}
        {showMeta && (
          <span
            className={`${dense} ${halfPill ? 'max-sm:border-0 max-sm:bg-transparent max-sm:px-0' : ''} shrink-0 rounded-full border border-[var(--border-locked)] font-mono-tabular font-digits font-semibold text-[var(--text-muted)] ${
              isPill || isMicro ? 'px-1 py-0 text-[10px] leading-none' : isTiny ? 'px-1.5 text-xs leading-3' : 'px-2 py-px text-xs leading-4'
            }`}
          >
            {item.durationMin > 0 ? formatDurationAr(item.durationMin) : (language === 'ar' ? 'موعد' : 'Point')}
          </span>
        )}
      </div>

      {!isCompact && (
        <div className={`mt-0.5 flex items-center justify-between gap-2 w-full text-xs text-[var(--text-muted)] ${dense}`}>
          <span className="font-mono-tabular font-digits truncate">{rangeText}</span>
          {!isCompact && item.subtitleAr && (
            <span className="truncate text-[var(--text-muted)]">{item.subtitleAr}</span>
          )}
        </div>
      )}

      {movable && zones.resizePx > 0 && (
        <div
          role="separator"
          aria-label={language === 'ar' ? 'تغيير المدة' : 'Resize duration'}
          style={resizeHitStyle}
          onPointerDown={(e) => { if (outsideStrip(e)) return; e.stopPropagation(); onResizePointerDown?.(e, item); }}
          onPointerMove={(e) => { e.stopPropagation(); onPointerMove?.(e); }}
          onPointerUp={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
          onPointerCancel={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
          onTouchMove={(e) => { e.stopPropagation(); e.preventDefault(); }}
          className={`absolute inset-x-2 bottom-0 cursor-ns-resize touch-none flex items-end justify-center pb-0.5 ${
            coarse ? (resizeTouchPx > zones.resizePx ? "after:content-[''] after:absolute after:bottom-0 after:start-5 after:end-0 after:h-[24px]" : '') : `${isTiny ? 'h-1.5' : 'h-2.5'} after:content-[''] after:absolute after:bottom-0 after:top-auto after:start-5 after:end-0 ${
              isCompact ? 'after:h-[var(--resize-hit-h)]' : 'after:h-[22px] max-sm:after:h-[28px]'
            }`
          }`}
        >
          <span className="h-0.5 w-8 rounded-full bg-[var(--dr-aqua)]/30 group-hover:bg-[var(--dr-aqua)]/80 transition-colors" />
        </div>
      )}

      <DockedSystemPills pills={dockedSystems} language={language} />
    </div>
  );
});

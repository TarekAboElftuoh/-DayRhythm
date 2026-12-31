import React, { useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { TimeBlockDetails, TimeBlockMeta } from './TimeBlockMeta';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { alignOffNowLine } from './alignOffNowLine';
import { FluentEmoji } from '../FluentEmoji';
import { CardGrip } from './CardGrip';
import { DockedSystemPills, type DockedSystemView } from './DockedSystemPills';
import { InsetTick, LapBody, pieceBox, piecePadding, SeamEdge, TouchKnob, type CardPiece } from './PuzzlePieces';
import { CAPSULE_RESERVE } from './SystemCapsule';
import { TITLE_ROWS_PX } from './puzzleLayout';
import { LAP_ROOM_PX } from './puzzleShapes';
import { cardHitZones, isCoarsePointer, isInRect } from './cardHitZones';
import { abutStyle, columnStyle, type ColumnSlot } from './timelineColumns';
import { KindGlyph, KIND_MARKS, KIND_SURFACE, ownEmoji } from './kindMark';

export type { DockedSystemView } from './DockedSystemPills';

/** Two cards that touch are drawn as one outline with a single line, and a knob, between them. */
const touchStyle = (slot: ColumnSlot | undefined): React.CSSProperties => ({
  ...(slot?.abutStart ? { borderTopLeftRadius: 0, borderTopRightRadius: 0, zIndex: 31 } : {}),
  ...(slot?.abutEnd ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottomWidth: 0 } : {}),
});

export interface ActiveTimeBlockCardProps {
  piece?: CardPiece;
  /** A capsule sits beside the title rows. */
  reserve?: boolean;
  slot?: ColumnSlot;
  item: DayTimelinePlacedItem;
  topPx: number;
  heightPx: number;
  language: AppLanguage;
  isNow: boolean;
  /** Now line position from the card top; set only on the current card. */
  nowOffsetPx?: number;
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
  piece,
  reserve,
  item,
  topPx,
  heightPx,
  language,
  isNow,
  nowOffsetPx,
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
  const isCompact = heightPx < 42;
  // Micro tier for 5–25 min slices (below the 30-min card). Leaves isTiny thresholds untouched.
  const isMicro = heightPx < 30;
  // Pill tier (the 20px floor of <15-min slices): one fully rounded compact row.
  const isPill = heightPx <= 20;
  // Tall current card: move the text off the now line when the line would cross it.
  // Shared shapes start their words at the top, where each part belongs to one card.
  const topAligned = reserve || (piece && piece.kind !== 'row' && piece.kind !== 'inset');
  const align = topAligned ? 'justify-start pt-1' : alignOffNowLine(heightPx, nowOffsetPx);
  // A title at the top of a shared shape steps below the now line instead of under it.
  const titleTop = piece?.kind === 'lap-bottom' && piece.overlapPx < LAP_ROOM_PX ? piece.overlapPx : 0;
  const belowNow = topAligned && nowOffsetPx !== undefined && nowOffsetPx >= titleTop && nowOffsetPx < titleTop + 24 && heightPx - nowOffsetPx >= 26
    ? nowOffsetPx + 5 : undefined;
  const movable = Boolean(onMovePointerDown);
  // Side-by-side blocks: on phones tighten chrome and allow 2-line titles when height permits.
  const sideBySide = (slot?.cols ?? 1) >= 2 || piece?.kind === 'row' || piece?.kind === 'inset';
  const solo = !piece && (slot?.cols ?? 1) === 1;
  // Render-time only: an event title often opens with the emoji already drawn beside it.
  const event = item.kind === 'event' ? splitLeadingEmoji(item.title, '') : null;
  const title = event?.cleanTitle || item.title;
  const eventEmoji = event && title !== event.emoji && (splitLeadingEmoji(item.emoji ?? '', '').emoji || event.emoji);
  // A second line needs 48px plus the details row, gap and borders.
  const denseTitle = sideBySide && heightPx >= 74 ? 'max-sm:whitespace-normal max-sm:line-clamp-2' : '';
  const titleSize = isTiny || heightPx < 46 ? 'text-[11px] leading-4' : 'text-xs leading-4';
  const surface = KIND_SURFACE[item.kind];
  const rangeText = `${formatMinutes12h(item.startMin, language)} – ${formatMinutes12h(item.endMin, language)}`;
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
  // Touch moves a card by long-press on its body, which leaves the whole width to the title.
  const showGrip = movable && !coarse && zones.gripPx > 0;
  const resizeTouchPx = coarse ? 44 : zones.resizePx;
  const resizeHitStyle: React.CSSProperties & { '--resize-hit-h': string } = {
    '--resize-hit-h': `${zones.resizePx}px`,
    ...(coarse ? { height: `${resizeTouchPx}px` } : {}),
  };
  // Chrome's touch slop can hand a body press to the grip or strip: check where the finger really is.
  const outsideStrip = (e: React.PointerEvent<HTMLElement>): boolean => {
    const r = cardRef.current?.getBoundingClientRect();
    return e.pointerType !== 'mouse' && Boolean(r) && !isInRect(e.clientX, e.clientY, { left: r!.left, right: r!.right, top: r!.bottom - resizeTouchPx, bottom: r!.bottom });
  };
  // One border colour at a time: a clash outranks "now", which outranks the kind.
  const line = item.taskClash ? 'color-mix(in srgb, var(--dr-warning) 70%, transparent)' : isNow ? 'color-mix(in srgb, var(--dr-aqua) 60%, transparent)' : undefined;
  const borderClass = item.taskClash ? 'border-[var(--dr-warning)]/70' : isNow ? 'border-[var(--dr-aqua)]/60' : piece || slot?.abutStart || slot?.abutEnd ? 'border-[var(--piece-line)]' : `${surface.borderClass} hover:border-[var(--dr-aqua)]/50`;
  const interactive = movable || Boolean(onSelect);

  return (
    // Plain positioned box, like the locked and background cards. A Framer `layout` projection
    // applies transforms from a stale box and caused the drift/shift when zoom or lanes changed.
    <div
      ref={cardRef}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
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
        ...(line ? { '--piece-line': line } : {}),
        ...(piece ? { ...pieceBox(piece), ...piecePadding(piece) } : { ...columnStyle(slot), ...(solo ? touchStyle(slot) : abutStyle(slot)) }),
        ...(belowNow ? { paddingTop: belowNow } : {}),
        // A capsule sits on the trailing (left, RTL) edge: keep the title row clear of it.
        ...(reserve ? { paddingInlineEnd: CAPSULE_RESERVE } : {}),
      } as React.CSSProperties}
      aria-label={`${title} (${rangeText})`}
      className={`group absolute z-30 flex flex-col ${align} ${isPill ? 'rounded-full' : 'rounded-xl'} border ${surface.bgClass} ${isMicro ? 'py-0 ps-3 pe-2' : isTiny ? 'ps-3 pe-2' : 'ps-3 pe-2'} text-start ${sideBySide ? 'max-sm:ps-2.5 max-sm:pe-1.5' : ''} ${shiftPx === undefined ? 'transition-colors' : 'transition-[transform,background-color,border-color] duration-150'} @container ${interactive && heightPx < 44 ? "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:top-1/2 pointer-coarse:before:-translate-y-1/2 pointer-coarse:before:h-[44px] pointer-coarse:before:content-['']" : ""} ${movable ? 'cursor-grab active:cursor-grabbing' : ''} select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] ${borderClass} ${isDragging ? 'opacity-30' : ''} ${piece?.kind === 'lap-bottom' ? 'pointer-events-none' : ''}`}
    >
      {piece?.kind === 'lap-bottom' && <LapBody piece={piece} heightPx={heightPx} />}
      {piece?.kind === 'row' && piece.seam && <SeamEdge seam={piece.seam} heightPx={heightPx} />}
      {piece?.kind === 'inset' && piece.offsetPx + heightPx / 2 > TITLE_ROWS_PX + 2 && <InsetTick />}
      {solo && slot?.abutStart && <TouchKnob />}
      {surface.bar && <span aria-hidden="true" style={{ ...surface.bar.style, ...(piece?.kind === 'lap-bottom' ? { top: piece.overlapPx + 5 } : {}) }} className={`pointer-events-none absolute inset-y-1.5 start-1 w-[3px] rounded-full ${surface.bar.className} ${piece?.kind === 'row' && piece.index > 0 || piece?.kind === 'inset' ? 'hidden' : ''}`} />}
      <div className={`relative flex items-center justify-between gap-2 min-w-0 w-full ${piece?.kind === 'lap-bottom' ? 'pointer-events-auto' : ''} ${sideBySide ? 'max-sm:gap-1' : ''} ${isTiny ? 'h-full' : ''}`}>
        <div className="flex items-center gap-1 min-w-0 flex-1">
          {showGrip && (
            <CardGrip
              language={language} coarse={coarse} isMicro={isMicro} isTiny={isTiny} isDragging={isDragging}
              onStart={(e) => onMovePointerDown?.(e, item, true)} onPointerMove={onPointerMove} onPointerEnd={onPointerEnd}
            />
          )}
          {eventEmoji && <FluentEmoji emoji={eventEmoji} size={16} className="@max-[120px]:hidden" />}
          {!event && <KindGlyph kind={item.kind} completed={item.completed} />}
          {!event && !isMicro && ownEmoji(item.emoji) && (
            <FluentEmoji emoji={item.emoji} size={13} className="shrink-0 @max-[340px]:hidden" />
          )}
          <bdi
            dir="auto"
            aria-label={`${KIND_MARKS[item.kind].labelAr}: ${title}`}
            className={`block max-w-full truncate whitespace-nowrap min-w-0 ${titleSize} ${denseTitle} font-semibold max-sm:font-medium ${
              item.completed ? 'line-through text-[var(--text-muted)]' : 'text-ink'
            }`}
          >
            {title}
          </bdi>
          {item.habit?.lockMerge && <Lock strokeWidth={1.75} role="img" aria-label="لا يسمح بالتداخل" className="@max-[200px]:hidden h-3 w-3 shrink-0 text-[var(--text-muted)]" />}
        </div>

        {sideBySide ? (
          <div className="@max-[340px]:hidden contents">
            <TimeBlockMeta item={item} language={language} compact={isCompact} micro={isMicro} />
          </div>
        ) : (
          <TimeBlockMeta item={item} language={language} compact={isCompact} micro={isMicro} />
        )}
      </div>
      {!isCompact && <TimeBlockDetails item={item} language={language} timeOnly={Boolean(piece)} className={`${showGrip ? 'ps-8' : surface.bar ? '' : 'max-sm:-ms-1'} ${heightPx < 50 ? 'max-sm:mt-0' : ''}`} />}

      {movable && zones.resizePx > 0 && (!coarse || (heightPx >= 88 && widthPx >= 60)) && (
        <div
          role="separator"
          aria-label={language === 'ar' ? 'تغيير المدة' : 'Resize duration'}
          style={resizeHitStyle}
          onPointerDown={(e) => { if (outsideStrip(e)) return; e.stopPropagation(); onResizePointerDown?.(e, item); }}
          onPointerMove={(e) => { e.stopPropagation(); onPointerMove?.(e); }}
          onPointerUp={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
          onPointerCancel={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
          onTouchMove={(e) => { e.stopPropagation(); e.preventDefault(); }}
          className={`pointer-events-auto absolute end-2 start-2 bottom-0 cursor-ns-resize touch-none flex items-end justify-center pb-0.5 ${
            coarse ? '' : `${isTiny ? 'h-1.5' : 'h-2.5'} after:content-[''] after:absolute after:bottom-0 after:top-auto after:start-5 after:end-0 ${
              isCompact ? 'after:h-[var(--resize-hit-h)]' : 'after:h-[22px] max-sm:after:h-[28px]'
            }`
          }`}
        >
          <span className={`h-0.5 w-8 rounded-full bg-[var(--dr-aqua)]/30 group-hover:bg-[var(--dr-aqua)]/80 transition-[background-color,opacity] ${coarse ? '' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'}`} />
        </div>
      )}

      <DockedSystemPills pills={dockedSystems} language={language} />
    </div>
  );
});

import React, { useContext } from 'react';
import { Lock, Moon } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr, type DayTimelineLockedBlock } from '../../engines/lifeRhythmEngine';
import { SLEEP_TAIL_BLOCK_ID } from '../../engines/rhythm/timelineTypes';
import type { BackgroundGridItem } from './types';
import { MedDoseSheetContext, MedPillButton, MedPillGlyph } from './MedDoseButtons';
import { DOSE_COLLISION_NOTE_AR } from '../../engines/rhythm/medicationSchedule';
import { columnStyle, type ColumnSlot } from './timelineColumns';
import type { Piece } from './puzzleLayout';
import { rowBox, rowPadding, SeamEdge } from './PuzzlePieces';
import { SystemCapsule } from './SystemCapsule';
import { SYSTEM_PILL_PX } from './collapseGapSystemSlices';
import { alignOffNowLine } from './alignOffNowLine';
import { FluentEmoji } from '../FluentEmoji';
import { compactRange, WAKE_BLOCK_ID } from './timeGridLayout';
import { TimeRange, TimeText } from '../ui/TimeText';

const HATCH_PATTERN =
  'repeating-linear-gradient(-45deg, color-mix(in srgb, var(--text-muted) 7%, transparent) 0px, color-mix(in srgb, var(--text-muted) 7%, transparent) 4px, transparent 4px, transparent 10px)';

export const LockedTimeBlockCard = React.memo(function LockedTimeBlockCard({
  block,
  slot,
  topPx,
  heightPx,
  sliceStartMin,
  sliceEndMin,
  isContinuation = false,
  language,
  isNow,
  isBlockedFlash = false,
  nowOffsetPx,
}: {
  block: DayTimelineLockedBlock;
  slot?: ColumnSlot;
  topPx: number;
  heightPx: number;
  sliceStartMin?: number;
  sliceEndMin?: number;
  isContinuation?: boolean;
  language: AppLanguage;
  isNow: boolean;
  isBlockedFlash?: boolean;
  nowOffsetPx?: number;
}) {
  const isWake = block.id === WAKE_BLOCK_ID;
  // The wake marker is a point in time: start time only, no lock or duration.
  const isUltraTiny = isWake || heightPx < 24;
  const isTall = heightPx >= 54;
  const isSleep = block.kind === 'sleep';
  const align = alignOffNowLine(heightPx, isNow ? nowOffsetPx : undefined);
  const isSuhoor = block.kind === 'suhoor';
  const isLane = (slot?.cols ?? 1) > 1;
  const segStart = sliceStartMin ?? block.startMin;
  const segEnd = sliceEndMin ?? block.endMin;
  const segDur = segEnd > segStart ? segEnd - segStart : block.durationMin;
  const isWrap = isContinuation || block.id.endsWith('_wrap');
  const title = isSleep && (isWrap || block.id === SLEEP_TAIL_BLOCK_ID) ? (language === 'ar' ? 'تتمة النوم' : 'Sleep continuation') : block.titleAr;
  const isPrayerLabeled = block.kind === 'prayer' && block.adhanMin !== undefined && block.prayerEndMin !== undefined;
  const displayStart = isPrayerLabeled ? block.adhanMin! : segStart;
  const from = formatMinutes12h(displayStart, language);
  const to = formatMinutes12h(isPrayerLabeled ? block.prayerEndMin! : segEnd, language);
  const rangeText = compactRange(from, to);

  return (
    <div
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        backgroundImage: isSleep || isSuhoor || isWake ? undefined : HATCH_PATTERN,
        ...columnStyle(slot),
      }}
      title={isLane ? title : undefined}
      aria-label={`${title} (${rangeText})`}
      className={`@container pointer-events-none select-none absolute z-20 flex flex-col ${align} rounded-lg border bg-well px-2 overflow-hidden transition-colors duration-200 ${
        isBlockedFlash
          ? 'border-amber-300/90 ring-2 ring-amber-400/40'
          : isNow ? 'border-[var(--dr-aqua)]' : isSleep || isWake ? 'border-transparent' : 'border-hairline'
      }`}
    >
      <div className="flex items-center justify-between gap-1 min-w-0 leading-none">
        <div className={`flex items-center gap-1 min-w-0 ${isLane ? '' : 'flex-1'}`}>
          {isSleep ? (
            <Moon strokeWidth={1.75} className="h-3 w-3 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          ) : (
            <FluentEmoji emoji={block.emoji} size={12} className="shrink-0 @max-[300px]:hidden" />
          )}
          <bdi dir="auto" className={`block min-w-0 max-w-full truncate pb-1 -mb-1 font-medium leading-4 text-ink ${heightPx < 26 ? 'text-[11px]' : 'text-xs'}`}>{title}</bdi>
        </div>

        {!isLane && (
          <span className="shrink-0 whitespace-nowrap font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] leading-4 text-[var(--text-muted)]">
            {isUltraTiny ? <TimeText value={from} /> : <TimeRange from={from} to={to} />}
          </span>
        )}

        {!isUltraTiny && !isLane && (
          <span className="inline-flex shrink-0 items-center gap-1 font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] leading-4 text-ink">
            {!isSleep && <Lock strokeWidth={1.75} className="h-2.5 w-2.5 shrink-0 text-[var(--text-muted)] @max-[300px]:hidden" aria-hidden="true" />}
            {block.afterAdhanMin ? (
              <span>
                <bdi dir="ltr">
                  <span className="hidden @max-[300px]:inline">+</span>
                  {block.afterAdhanMin}
                </bdi>{' '}
                د<span className="@max-[300px]:hidden"> من الأذان</span>
              </span>
            ) : (
              <span className="@max-[300px]:hidden">{formatDurationAr(segDur)}</span>
            )}
          </span>
        )}
      </div>

      {isTall && !isLane && block.subtitleAr && (
        <span className="mt-0.5 truncate dr-phone-micro text-[11px] leading-tight text-[var(--text-muted)]">{block.subtitleAr}</span>
      )}
    </div>
  );
});

export const BackgroundTimeBlockCard = React.memo(function BackgroundTimeBlockCard({
  slot,
  piece,
  item,
  topPx,
  heightPx = SYSTEM_PILL_PX,
  language,
  isNow,
}: {
  slot?: ColumnSlot;
  piece?: Piece;
  item: BackgroundGridItem;
  topPx: number;
  heightPx?: number;
  language: AppLanguage;
  isNow: boolean;
}) {
  const rangeText = `${formatMinutes12h(item.startMin, language)} – ${formatMinutes12h(item.endMin, language)}`;
  const tappable = useContext(MedDoseSheetContext) !== null && Boolean(item.med);
  if (piece?.kind === 'capsule') {
    return <SystemCapsule item={item} isNow={isNow} language={language} style={{ top: `${topPx}px`, [piece.side === 'end' ? 'left' : 'right']: piece.side === 'end' ? '10px' : '18px', maxWidth: piece.paired ? 'calc(50% - 17px)' : '56%', zIndex: 33 }} />;
  }
  const row = piece?.kind === 'row' ? piece : undefined;
  const time = <TimeText value={formatMinutes12h(item.startMin, language)} />;
  // Tall enough beside a card for the time under the name, like the card itself.
  const twoLines = heightPx >= 40;
  // In a shared row the emoji leads and the check closes the row, as in the list.
  const sideMed = Boolean(row && item.med && twoLines);

  // Non-blocking system item: a quiet line at its start minute, or a piece of a shared row. Pointer-events stay
  // off, so it never blocks anything; a medication keeps its own 44px target above the cards.
  return (
    <div
      style={{ top: `${topPx}px`, height: `${heightPx}px`, ...(row ? { ...rowBox(row), ...rowPadding(row) } : columnStyle(slot)) }}
      aria-label={`${item.title} (${rangeText})${item.med && item.subtitleAr ? ` · ${item.subtitleAr}` : ''}`}
      className={`dr-fill-system pointer-events-none select-none absolute @container ${row ? '' : tappable ? 'z-[31]' : 'z-10'} flex items-center border px-2 ${twoLines ? 'rounded-xl' : 'rounded-[10px]'} ${
        isNow ? 'border-[var(--dr-aqua)]/60' : row ? 'border-[var(--piece-line)]' : 'border-transparent'
      }`}
    >
      {row?.seam && <SeamEdge seam={row.seam} heightPx={heightPx} />}
      <div className={`relative flex w-full items-center justify-between min-w-0 overflow-hidden ${row ? 'gap-1' : 'gap-2'}`}>
        <div className="flex items-center gap-1.5 min-w-0">
          {item.med ? !sideMed && <MedPillGlyph med={item.med} /> : <Lock strokeWidth={1.75} className="h-2.5 w-2.5 shrink-0 text-[var(--text-muted)] @max-[180px]:hidden" aria-hidden="true" />}
          <FluentEmoji emoji={item.emoji} size={12} className={`shrink-0 ${item.med && !sideMed ? '@max-[180px]:hidden' : '@max-[90px]:hidden'}`} />
          <span className="flex min-w-0 flex-col">
            {item.title === 'الشمس الحمراء' ? (
              <span className="truncate text-xs font-medium leading-4 text-ink">
                <span className="@max-[150px]:hidden">{item.title}</span>
                <span className="hidden @max-[150px]:inline">شمس حمراء</span>
              </span>
            ) : <bdi dir="auto" className="block min-w-0 max-w-full truncate pb-1 -mb-1 text-xs font-medium leading-4 text-ink">{item.title}</bdi>}
            {twoLines && <span className="truncate font-mono-tabular text-[11px] leading-4 text-[var(--text-muted)]">{time}</span>}
          </span>
          {item.med && item.med.doses.length > 1 && <span className="truncate dr-phone-micro text-[11px] text-amber-300 sun:text-amber-800 @max-[240px]:hidden">{DOSE_COLLISION_NOTE_AR}</span>}
        </div>
        {/* A narrow piece gives the room to the name; the ruler and the sheet show the time. */}
        {!twoLines && (
          <span className={`shrink-0 font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] leading-4 text-[var(--text-muted)] ${item.med ? '@max-[180px]:hidden' : row ? '@max-[118px]:hidden' : ''}`}>
            {time}
          </span>
        )}
        {sideMed && item.med && <MedPillGlyph med={item.med} />}
      </div>
      {item.med && <MedPillButton blockId={item.id} label={item.title} />}
    </div>
  );
});

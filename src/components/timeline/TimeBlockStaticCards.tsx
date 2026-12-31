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
          : isNow ? 'border-[var(--dr-aqua)]' : 'border-hairline'
      }`}
    >
      <div className="flex items-center justify-between gap-1 min-w-0 leading-none">
        <div className={`flex items-center gap-1 min-w-0 ${isLane ? '' : 'flex-1'}`}>
          {isSleep ? (
            <Moon strokeWidth={1.75} className="h-3 w-3 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          ) : (
            <FluentEmoji emoji={block.emoji} size={12} className="shrink-0 @max-[300px]:hidden" />
          )}
          <bdi dir="auto" className={`block min-w-0 max-w-full truncate font-medium leading-4 text-ink ${heightPx < 26 ? 'text-[11px]' : 'text-xs'}`}>{title}</bdi>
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
  item,
  topPx,
  language,
  isNow,
}: {
  slot?: ColumnSlot;
  item: BackgroundGridItem;
  topPx: number;
  language: AppLanguage;
  isNow: boolean;
}) {
  const rangeText = `${formatMinutes12h(item.startMin, language)} – ${formatMinutes12h(item.endMin, language)}`;
  const tappable = useContext(MedDoseSheetContext) !== null && Boolean(item.med);

  // Non-blocking system item: a compact pill pinned at its start minute. It is an overlay, not a lane
  // card: no height from its duration, no column, pointer-events off, so it never splits or blocks anything.
  // A medication pill is the exception: it sits above the cards (z-30) so its whole 44px target is reachable.
  return (
    <div
      style={{ top: `${topPx}px`, height: '20px', ...columnStyle(slot) }}
      aria-label={`${item.title} (${rangeText})${item.med && item.subtitleAr ? ` · ${item.subtitleAr}` : ''}`}
      className={`pointer-events-none select-none absolute @container ${tappable ? 'z-[31]' : 'z-10'} flex items-center rounded-full border border-dashed bg-well px-1 sm:px-2 ${
        isNow ? 'border-teal-300/40' : 'border-teal-800/70'
      }`}
    >
      <div className="flex w-full items-center justify-between gap-2 min-w-0 overflow-hidden">
        <div className="flex items-center gap-1 min-w-0">
          {item.med ? <MedPillGlyph med={item.med} /> : <Lock strokeWidth={1.75} className="h-2.5 w-2.5 shrink-0 text-[var(--text-muted)] @max-[180px]:hidden" aria-hidden="true" />}
          <FluentEmoji emoji={item.emoji} size={12} className={`shrink-0 ${item.med ? '@max-[180px]:hidden' : '@max-[140px]:hidden'}`} />
          {item.title === 'الشمس الحمراء' ? (
            <span className="truncate text-xs font-medium leading-4 text-ink">
              <span className="@max-[150px]:hidden">{item.title}</span>
              <span className="hidden @max-[150px]:inline">شمس حمراء</span>
            </span>
          ) : <bdi dir="auto" className="block min-w-0 max-w-full truncate text-xs font-medium leading-4 text-ink">{item.title}</bdi>}
          {item.med && item.med.doses.length > 1 && <span className="truncate dr-phone-micro text-[11px] text-amber-300 sun:text-amber-800 @max-[240px]:hidden">{DOSE_COLLISION_NOTE_AR}</span>}
        </div>
        {/* A narrow lane gives the room to the medication name; the ruler and the sheet show the time. */}
        <span className={`shrink-0 font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] leading-4 text-[var(--text-muted)] ${item.med ? '@max-[180px]:hidden' : ''}`}>
          <TimeText value={formatMinutes12h(item.startMin, language)} />
        </span>
      </div>
      {item.med && <MedPillButton blockId={item.id} label={item.title} />}
    </div>
  );
});

import React from 'react';
import { Lock, Moon } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr, type DayTimelineLockedBlock } from '../../engines/lifeRhythmEngine';
import type { BackgroundGridItem } from './types';
import { columnStyle, type ColumnSlot } from './timelineColumns';

const HATCH_PATTERN =
  'repeating-linear-gradient(-45deg, rgba(127,255,212,0.04) 0px, rgba(127,255,212,0.04) 4px, transparent 4px, transparent 10px)';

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
}) {
  const isUltraTiny = heightPx < 24;
  const isTiny = heightPx < 34;
  const isCompact = heightPx < 54;
  const isSleep = block.kind === 'sleep';
  const isSuhoor = block.kind === 'suhoor';
  const isLane = (slot?.cols ?? 1) > 1;
  const segStart = sliceStartMin ?? block.startMin;
  const segEnd = sliceEndMin ?? block.endMin;
  const segDur = segEnd > segStart ? segEnd - segStart : block.durationMin;
  const title = isSleep && isContinuation ? (language === 'ar' ? 'تتمة النوم' : 'Sleep continuation') : block.titleAr;
  const rangeText = `${formatMinutes12h(segStart, language)} – ${formatMinutes12h(segEnd, language)}`;

  return (
    <div
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        backgroundImage: isSleep || isSuhoor ? undefined : HATCH_PATTERN,
        ...columnStyle(slot),
      }}
      title={isLane ? title : undefined}
      aria-label={`${title} (${rangeText})`}
      className={`pointer-events-none select-none absolute z-20 flex flex-col justify-center rounded-xl border px-2 overflow-hidden transition-colors duration-200 ${
        isBlockedFlash
          ? `${isSleep ? 'bg-[#06090D]' : 'bg-[#091210]'} border-amber-300/90 ring-2 ring-amber-400/40`
          : isSleep
            ? 'bg-[#06090D] border-white/15'
            : isSuhoor
              ? 'bg-[#120E05] border-amber-300/40'
            : `bg-[#091210] ${isNow ? 'border-[#7FFFD4]/50' : 'border-[#7FFFD4]/25'}`
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1 min-w-0">
          {isSleep ? (
            <Moon strokeWidth={1.75} className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
          ) : (
            <span className="text-xs leading-none shrink-0" aria-hidden="true">
              {block.emoji}
            </span>
          )}
          <span className="truncate text-xs font-medium leading-tight text-zinc-100">{title}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isUltraTiny && (
            <span className="font-mono-tabular font-digits text-xs text-zinc-400">
              {formatMinutes12h(segStart, language)}
            </span>
          )}
          {!isUltraTiny && !isLane && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-1.5 py-0.5 font-mono-tabular font-digits text-[11px] leading-none text-zinc-300">
              {!isSleep && <Lock strokeWidth={1.75} className="h-2.5 w-2.5 shrink-0 text-zinc-400" aria-hidden="true" />}
              <span>{block.afterAdhanMin ? `${block.afterAdhanMin} د من الأذان` : formatDurationAr(segDur)}</span>
            </span>
          )}
        </div>
      </div>

      {!isUltraTiny && !isLane && (
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] leading-tight text-zinc-400">
          <span className="font-mono-tabular font-digits truncate">
            {isTiny ? formatMinutes12h(segStart, language) : rangeText}
          </span>
          {!isCompact && block.subtitleAr && (
            <span className="truncate text-zinc-400">{block.subtitleAr}</span>
          )}
        </div>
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

  // Non-blocking system item: a compact pill pinned at its start minute. It is an overlay, not a lane
  // card: no height from its duration, no column, pointer-events off, so it never splits or blocks anything.
  return (
    <div
      style={{ top: `${topPx}px`, height: '20px', ...columnStyle(slot) }}
      aria-label={`${item.title} (${rangeText})`}
      className={`pointer-events-none select-none absolute z-10 flex items-center rounded-full border border-dashed bg-black/85 px-2 overflow-hidden opacity-85 ${
        isNow ? 'border-teal-300/40' : 'border-teal-800/70'
      }`}
    >
      <div className="flex w-full items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1 min-w-0">
          <Lock strokeWidth={1.75} className="h-2.5 w-2.5 shrink-0 text-zinc-400" aria-hidden="true" />
          <span className="text-xs leading-none shrink-0" aria-hidden="true">{item.emoji}</span>
          <span className="truncate text-xs font-medium text-zinc-300">{item.title}</span>
        </div>
        <span className="shrink-0 font-mono-tabular font-digits text-xs text-zinc-400">
          {formatMinutes12h(item.startMin, language)}
        </span>
      </div>
    </div>
  );
});

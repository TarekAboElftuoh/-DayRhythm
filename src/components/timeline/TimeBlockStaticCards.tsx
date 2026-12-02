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
  language,
  isNow,
}: {
  block: DayTimelineLockedBlock;
  slot?: ColumnSlot;
  topPx: number;
  heightPx: number;
  language: AppLanguage;
  isNow: boolean;
}) {
  const isTiny = heightPx < 34;
  const isCompact = heightPx < 54;
  const isSleep = block.kind === 'sleep';
  const isLane = (slot?.cols ?? 1) > 1;
  const rangeText = `${formatMinutes12h(block.startMin, language)} – ${formatMinutes12h(block.endMin, language)}`;

  return (
    <div
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        backgroundImage: isSleep ? undefined : HATCH_PATTERN,
        ...columnStyle(slot),
      }}
      title={isLane ? block.titleAr : undefined}
      aria-label={`${block.titleAr} (${rangeText})`}
      className={`pointer-events-none select-none absolute z-20 flex flex-col justify-center rounded-xl border px-2.5 overflow-hidden ${
        isSleep
          ? 'bg-[#05070A]/95 border-white/15'
          : `bg-[#040807]/95 ${isNow ? 'border-[#7FFFD4]/50' : 'border-[#7FFFD4]/20'}`
      }`}
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {isSleep ? (
            <Moon strokeWidth={1.75} className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
          ) : (
            <Lock strokeWidth={1.75} className="h-3 w-3 shrink-0 text-zinc-500" aria-hidden="true" />
          )}
          {!isSleep && (
            <span className="text-xs leading-none shrink-0" aria-hidden="true">
              {block.emoji}
            </span>
          )}
          <span className="truncate text-xs font-medium text-zinc-200">{block.titleAr}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isTiny && (
            <span className="font-mono-tabular text-xs text-zinc-500">
              {formatMinutes12h(block.startMin, language)}
            </span>
          )}
          {!isLane && (
            <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 font-mono-tabular text-xs text-zinc-400">
              {formatDurationAr(block.durationMin)}
            </span>
          )}
        </div>
      </div>

      {!isTiny && !isLane && (
        <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-zinc-500">
          <span className="font-mono-tabular truncate">{rangeText}</span>
          {!isCompact && block.subtitleAr && (
            <span className="truncate text-zinc-600">{block.subtitleAr}</span>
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
      className={`pointer-events-none select-none absolute z-10 flex items-center rounded-full border border-dashed bg-black/80 px-2 overflow-hidden opacity-80 ${
        isNow ? 'border-teal-300/35' : 'border-teal-900/70'
      }`}
    >
      <div className="flex w-full items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Lock strokeWidth={1.75} className="h-2.5 w-2.5 shrink-0 text-zinc-500" aria-hidden="true" />
          <span className="text-xs leading-none shrink-0" aria-hidden="true">{item.emoji}</span>
          <span className="truncate text-xs font-medium text-zinc-400">{item.title}</span>
        </div>
        <span className="shrink-0 font-mono-tabular text-xs text-zinc-500">
          {formatMinutes12h(item.startMin, language)}
        </span>
      </div>
    </div>
  );
});

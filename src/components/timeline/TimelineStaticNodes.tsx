import React from 'react';
import { m } from 'framer-motion';
import { Lock } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import {
  formatDurationAr,
  type DayTimelineGhostSlot,
  type DayTimelineLockedBlock,
  type SnapToFreeWindowResult,
} from '../../engines/lifeRhythmEngine';
import { SPRING_SNAPPY, type PlacementTarget } from './types';
import { MedDoseButtons } from './MedDoseButtons';

export const TimelineGhostNode: React.FC<{
  ghost: DayTimelineGhostSlot;
  language: AppLanguage;
  dragState: { target: PlacementTarget; snapped: SnapToFreeWindowResult | null } | null;
  onSelectGhostSlot: (ghost: DayTimelineGhostSlot) => void;
}> = ({ ghost, language, dragState, onSelectGhostSlot }) => {
  const isSnapTarget =
    Boolean(dragState?.snapped?.snapped) &&
    dragState!.snapped!.startMin >= ghost.startMin &&
    dragState!.snapped!.startMin < ghost.endMin;

  return (
    <m.div
      key={ghost.id}
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={SPRING_SNAPPY}
      className="relative flex items-stretch gap-3"
    >
      <span
        aria-hidden="true"
        className="relative z-10 mt-4 -me-[19px] sm:-me-[21px] h-2.5 w-2.5 rounded-full border border-[var(--dr-aqua)] bg-[#7FFFD4]/40 shrink-0"
      />
      <button
        type="button"
        onClick={() => onSelectGhostSlot(ghost)}
        style={{ backgroundColor: 'rgba(127, 255, 212, 0.14)' }}
        className={`flex-1 min-h-[48px] rounded-2xl border px-3.5 py-2.5 text-end flex items-center justify-between gap-3 cursor-pointer transition-all ${
          isSnapTarget
            ? 'border-[var(--dr-aqua)] ring-2 ring-[#7FFFD4]/35 scale-[1.01]'
            : 'border-dashed border-[#7FFFD4]/45 hover:border-[var(--dr-aqua)]'
        }`}
      >
        <div className="min-w-0">
          <div className="text-xs font-bold text-[var(--dr-aqua)] flex items-center gap-1.5">
            <span>✨ {ghost.label}</span>
            <span className="text-xs font-normal text-zinc-300">
              ({formatDurationAr(ghost.durationMin)})
            </span>
          </div>
          <div className="font-mono-tabular text-xs text-zinc-200 mt-0.5">
            {formatMinutes12h(ghost.startMin, language)} – {formatMinutes12h(ghost.endMin, language)}
          </div>
        </div>
        <span className="shrink-0 rounded-xl bg-[var(--dr-aqua)] text-black px-2.5 py-1 text-xs font-bold">
          ضعها هنا
        </span>
      </button>
    </m.div>
  );
};

export const TimelineLockedNode: React.FC<{
  blk: DayTimelineLockedBlock;
  language: AppLanguage;
  nowMinutes: number;
}> = ({ blk, language, nowMinutes }) => {
  const isNow = nowMinutes >= blk.startMin && nowMinutes < blk.endMin && blk.endMin <= 1440;
  return (
    <div key={blk.id} className="relative flex items-stretch gap-3">
      <span
        aria-hidden="true"
        className={`relative z-10 mt-3.5 -me-[19px] sm:-me-[21px] h-2.5 w-2.5 rounded-full border shrink-0 ${
          isNow
            ? 'bg-[var(--dr-aqua)] border-[var(--dr-aqua)]'
            : 'bg-[var(--bg-canvas)] border-zinc-600'
        }`}
      />
      <div
        aria-label={blk.med ? blk.titleAr : `${blk.titleAr} (وقت محمي غير قابل للتعديل)`}
        className={`flex-1 rounded-2xl border px-3.5 py-2.5 select-none transition-colors ${
          isNow
            ? 'border-[var(--border-active)] bg-[var(--bg-locked)]'
            : 'border-[var(--border-locked)] bg-[var(--bg-locked)] opacity-85'
        }`}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-lg leading-none shrink-0" aria-hidden="true">
              {blk.emoji}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs sm:text-sm font-semibold text-zinc-300 truncate">
                  {blk.titleAr}
                </span>
                {!blk.med && <Lock strokeWidth={1.75} className="w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />}
                {isNow && <span className="text-xs font-bold text-[var(--dr-aqua)]">· الآن</span>}
              </div>
              <div className="font-mono-tabular text-xs text-zinc-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                {blk.durationMin === 0 ? (
                  <span>{formatMinutes12h(blk.startMin, language)}</span>
                ) : (
                  <>
                    <span>
                      {formatMinutes12h(blk.startMin, language)} – {formatMinutes12h(blk.endMin, language)}
                    </span>
                    <span>· {formatDurationAr(blk.durationMin)}</span>
                  </>
                )}
                {blk.subtitleAr && <span className={`font-sans ${(blk.med?.doses.length ?? 0) > 1 ? 'text-amber-300' : 'text-zinc-500'}`}>· {blk.subtitleAr}</span>}
              </div>
            </div>
          </div>
          {blk.med && <MedDoseButtons med={blk.med} title={blk.titleAr} />}
        </div>
      </div>
    </div>
  );
};

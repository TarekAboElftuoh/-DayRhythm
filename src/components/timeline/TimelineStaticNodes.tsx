import React from 'react';
import { glassSurface } from '../ui/sheetTokens';
import { Lock } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { TimeRange, TimeText } from '../ui/TimeText';
import {
  formatDurationAr,
  type DayTimelineLockedBlock,
} from '../../engines/lifeRhythmEngine';
import { MedDoseButtons } from './MedDoseButtons';
import { FluentEmoji } from '../FluentEmoji';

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
        className={`relative z-10 mt-3.5 -ms-[14px] sm:-ms-[16px] h-2.5 w-2.5 rounded-full border shrink-0 ${
          isNow
            ? 'bg-[var(--dr-aqua)] border-[var(--dr-aqua)]'
            : 'bg-[var(--bg-canvas)] border-[var(--border-locked)]'
        }`}
      />
      <div
        aria-label={blk.med ? blk.titleAr : `${blk.titleAr} (وقت محمي غير قابل للتعديل)`}
        className={`min-w-0 flex-1 rounded-2xl border px-3.5 py-2.5 select-none transition-colors ${glassSurface} ${
          isNow
            ? 'ring-1 ring-inset ring-[var(--dr-aqua)]'
            : 'opacity-85'
        }`}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <FluentEmoji emoji={blk.emoji} size={18} className="shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={`dr-phone-body min-w-0 text-xs sm:text-sm font-semibold text-ink ${blk.med ? '[overflow-wrap:anywhere]' : 'truncate'}`}>
                  {blk.titleAr}
                </span>
                {!blk.med && <Lock strokeWidth={1.75} className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />}
                {isNow && <span className="dr-phone-meta text-xs font-bold text-[var(--dr-aqua)]">· الآن</span>}
              </div>
              <div className="font-mono-tabular dr-phone-meta text-xs text-[var(--text-muted)] mt-0.5 flex items-center gap-x-2.5 gap-y-1 flex-wrap">
                {blk.durationMin === 0 ? (
                  <span><TimeText value={formatMinutes12h(blk.startMin, language)} /></span>
                ) : (
                  <>
                    <span>
                      <TimeRange from={formatMinutes12h(blk.startMin, language)} to={formatMinutes12h(blk.endMin, language)} />
                    </span>
                    <span>{formatDurationAr(blk.durationMin)}</span>
                  </>
                )}
                {blk.subtitleAr && <span className={(blk.med?.doses.length ?? 0) > 1 ? 'text-amber-300 sun:text-amber-800' : 'text-[var(--text-muted)]'}>{blk.subtitleAr}</span>}
              </div>
            </div>
          </div>
          {blk.med && <MedDoseButtons med={blk.med} title={blk.titleAr} />}
        </div>
      </div>
    </div>
  );
};

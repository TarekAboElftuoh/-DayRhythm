import React from 'react';
import { ChevronDown, History } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';

export const PAST_FOLD_THRESHOLD_PX = 48;
export const PAST_FOLD_BREATHING_PX = 20;

export function computePastFoldOffset(
  nowTopPx: number,
  futureDay: boolean,
  showPast: boolean,
): { canFoldPast: boolean; pastFolded: boolean; foldOffsetPx: number } {
  const canFoldPast = !futureDay && nowTopPx > PAST_FOLD_THRESHOLD_PX;
  const pastFolded = canFoldPast && !showPast;
  const foldOffsetPx = pastFolded ? Math.max(0, Math.round(nowTopPx - PAST_FOLD_BREATHING_PX)) : 0;
  return { canFoldPast, pastFolded, foldOffsetPx };
}

export const PastHoursFoldRow: React.FC<{
  language: AppLanguage;
  pastFolded: boolean;
  clampedNow: number;
  pastItemCount: number;
  onToggle: () => void;
}> = ({ language, pastFolded, clampedNow, pastItemCount, onToggle }) => {
  const isAr = language === 'ar';
  const label = isAr ? 'ما مضى' : 'Past hours';
  const actionLabel = pastFolded ? (isAr ? 'إظهار' : 'Show') : (isAr ? 'إخفاء' : 'Hide');

  return (
    <div className="border-b border-hairline px-2">
      <button
        type="button"
        data-past-hours-toggle
        aria-expanded={!pastFolded}
        onClick={onToggle}
        className="dr-press w-full min-h-[44px] px-2.5 py-2 flex items-center justify-between gap-2 rounded-xl text-[13px] text-[var(--text-muted)] hover:text-ink hover:bg-ink/5 cursor-pointer transition-colors duration-150 motion-reduce:transition-none"
      >
        <span className="flex items-center gap-2 min-w-0">
          <History strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
          <span className="font-semibold text-ink shrink-0">{label}</span>
          <span className="font-mono-tabular font-digits text-[13px] text-[var(--text-muted)] truncate">
            <bdi dir="ltr">{formatMinutes12h(0, language)} – {formatMinutes12h(clampedNow, language)}</bdi>
          </span>
          {pastItemCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-surface)] border border-hairline font-mono-tabular font-digits text-[13px] leading-none text-[var(--text-muted)] shrink-0">
              <bdi dir="ltr">{pastItemCount}</bdi>
            </span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0 font-semibold text-[var(--dr-aqua)]">
          <span>{actionLabel}</span>
          <ChevronDown
            strokeWidth={2}
            aria-hidden="true"
            className={`w-4 h-4 transition-transform duration-200 ease-out motion-reduce:transition-none ${pastFolded ? '' : 'rotate-180'}`}
          />
        </span>
      </button>
    </div>
  );
};

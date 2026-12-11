import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { TimelineViewModeToggle } from './TimelineViewModeToggle';
import type { TimelineViewMode } from './useTimelineViewMode';

export interface TimelineFilterBarProps {
  listOnly: boolean;
  viewMode: TimelineViewMode;
  language: AppLanguage;
  onViewModeChange: (mode: TimelineViewMode) => void;
  showBackgroundEvents: boolean;
  onToggleBackground: () => void;
  unplacedCount: number;
  onOpenAutoPlace: () => void;
}

/** Top filter toolbar for DayTimelineView: list/grid toggle, system items pill, and unplaced count. */
export const TimelineFilterBar: React.FC<TimelineFilterBarProps> = ({
  listOnly, viewMode, language, onViewModeChange,
  showBackgroundEvents, onToggleBackground, unplacedCount, onOpenAutoPlace,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 rounded-xl border glass-card px-2.5 sm:px-3.5 py-2 text-xs">
    {!listOnly && <TimelineViewModeToggle viewMode={viewMode} language={language} onChange={onViewModeChange} />}
    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      {!listOnly && (
        <button
          type="button"
          aria-pressed={showBackgroundEvents}
          onClick={onToggleBackground}
          className={`glass-pill inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 max-sm:min-h-11 whitespace-nowrap text-[11px] sm:text-xs font-medium cursor-pointer ${showBackgroundEvents ? 'text-[var(--dr-aqua)]' : ''}`}
        >
          <span>{language === 'ar' ? 'مواعيد النظام' : 'System items'}</span>
        </button>
      )}
      {unplacedCount > 0 && (
        <button
          type="button"
          onClick={onOpenAutoPlace}
          className="inline-flex max-sm:min-h-11 whitespace-nowrap cursor-pointer items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] sm:text-xs font-semibold text-amber-300"
        >
          <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>تحتاج توظيف</span>
          <span className="font-mono-tabular">· {unplacedCount}</span>
        </button>
      )}
    </div>
  </div>
);

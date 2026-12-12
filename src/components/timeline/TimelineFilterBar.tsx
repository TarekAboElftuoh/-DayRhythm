import React from 'react';
import { glassSurface } from '../ui/sheetTokens';
import { AlertTriangle, FastForward, Layers } from 'lucide-react';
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
  canCascade?: boolean;
  onOpenCascade?: () => void;
}

const toolbarButton = 'glass-pill inline-flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap text-xs cursor-pointer sm:h-auto sm:w-auto sm:px-3 sm:py-1';

export const TimelineFilterBar: React.FC<TimelineFilterBarProps> = ({
  listOnly, viewMode, language, onViewModeChange,
  showBackgroundEvents, onToggleBackground, unplacedCount, onOpenAutoPlace, canCascade, onOpenCascade,
}) => listOnly && unplacedCount <= 0 ? null : (
  <div className={`flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 rounded-xl border px-2.5 sm:px-3.5 py-2 text-xs ${glassSurface}`}>
    {!listOnly && (
      <div className="flex flex-1 flex-nowrap items-center justify-between gap-1.5 max-sm:basis-full sm:gap-2">
        <TimelineViewModeToggle viewMode={viewMode} language={language} onChange={onViewModeChange} />
        <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2">
          {canCascade && onOpenCascade && (
            <button
              type="button"
              onClick={onOpenCascade}
              aria-label="إزاحة المواعيد المرنة"
              className={`${toolbarButton} font-semibold text-[var(--dr-aqua)]`}
            >
              <FastForward strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">إزاحة</span>
            </button>
          )}
          <button
            type="button"
            aria-label={language === 'ar' ? 'مواعيد النظام' : 'System items'}
            aria-pressed={showBackgroundEvents}
            onClick={onToggleBackground}
            className={`${toolbarButton} font-medium ${showBackgroundEvents ? 'text-[var(--dr-aqua)]' : ''}`}
          >
            <Layers strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{language === 'ar' ? 'مواعيد النظام' : 'System items'}</span>
          </button>
        </div>
      </div>
    )}
    {unplacedCount > 0 && (
      <button
        type="button"
        onClick={onOpenAutoPlace}
        className="inline-flex max-sm:min-h-11 whitespace-nowrap cursor-pointer items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] sm:text-xs font-semibold text-amber-300 [html.theme-sun_&]:text-amber-800"
      >
        <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>تحتاج توظيف</span>
        <span className="font-mono-tabular">· <bdi>{unplacedCount}</bdi></span>
      </button>
    )}
  </div>
);

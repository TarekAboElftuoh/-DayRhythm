import React from 'react';
import { glassSurface } from '../ui/sheetTokens';
import { AlertTriangle, FastForward, Layers } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { TimelineViewModeToggle } from './TimelineViewModeToggle';
import type { TimelineViewMode } from './useTimelineViewMode';

export interface TimelineFilterBarProps {
  listOnly: boolean;
  embedded?: boolean;
  viewMode: TimelineViewMode;
  language: AppLanguage;
  onViewModeChange: (mode: TimelineViewMode) => void;
  showBackgroundEvents: boolean;
  onToggleBackground: () => void;
  unplacedCount?: number;
  onOpenAutoPlace?: () => void;
  canCascade?: boolean;
  onOpenCascade?: () => void;
}

const toolbarButton = 'dr-press dr-press--chip glass-pill inline-flex h-11 w-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap text-xs cursor-pointer sm:w-auto sm:px-3 sm:py-1';

export const TimelineFilterBar: React.FC<TimelineFilterBarProps> = ({
  listOnly, embedded, viewMode, language, onViewModeChange,
  showBackgroundEvents, onToggleBackground, unplacedCount = 0, onOpenAutoPlace, canCascade, onOpenCascade,
}) => listOnly && unplacedCount <= 0 ? null : (
  // Embedded: the bar dissolves into the toolbar row, so the view switch holds the start and tools hold the end.
  <div className={`text-xs ${embedded ? 'contents' : `flex flex-wrap items-center gap-2 rounded-xl border p-2 ${glassSurface}`}`}>
    {!listOnly && (
      <TimelineViewModeToggle viewMode={viewMode} language={language} onChange={onViewModeChange} className="order-first me-auto" />
    )}
    {unplacedCount > 0 && onOpenAutoPlace && (
      <button
        type="button"
        onClick={onOpenAutoPlace}
        aria-label={`تحتاج توظيفًا: ${unplacedCount}`}
        className="dr-press dr-press--chip inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full border border-amber-400/30 bg-amber-400/10 px-2 text-xs font-semibold text-amber-300 sm:gap-2 sm:px-3 sun:text-amber-800"
      >
        <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="max-sm:hidden">تحتاج توظيفًا</span>
        <span className="font-mono-tabular"><span className="max-sm:hidden">· </span><bdi dir="ltr">{unplacedCount}</bdi></span>
      </button>
    )}
    {!listOnly && canCascade && onOpenCascade && (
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
    {!listOnly && (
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
    )}
  </div>
);

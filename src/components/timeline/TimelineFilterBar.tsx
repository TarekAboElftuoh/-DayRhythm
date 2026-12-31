import React from 'react';
import { CHOICE_OFF, CHOICE_ON } from '../ui/choiceStyles';
import { glassSurface } from '../ui/sheetTokens';
import { FastForward, Layers } from 'lucide-react';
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

const toolbarButton = 'dr-press inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 dr-phone-meta text-xs cursor-pointer sm:gap-2 sm:px-3 sm:py-1';

export const TimelineFilterBar: React.FC<TimelineFilterBarProps> = ({
  listOnly, embedded, viewMode, language, onViewModeChange,
  showBackgroundEvents, onToggleBackground, canCascade, onOpenCascade,
}) => listOnly ? null : (
  // Embedded: the bar dissolves into the toolbar row, so the view switch holds the start and tools hold the end.
  <div className={`dr-phone-meta text-xs ${embedded ? 'contents' : `flex flex-wrap items-center gap-2 rounded-xl border p-2 ${glassSurface}`}`}>
    <TimelineViewModeToggle viewMode={viewMode} language={language} onChange={onViewModeChange} className="order-first me-auto" />
    {canCascade && onOpenCascade && (
      <button
        type="button"
        onClick={onOpenCascade}
        aria-label="إزاحة المواعيد المرنة"
        className={`${toolbarButton} ${CHOICE_OFF}`}
      >
        <FastForward strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
        <span>إزاحة</span>
      </button>
    )}
    <button
      type="button"
      aria-label={language === 'ar' ? 'مواعيد النظام' : 'System items'}
      aria-pressed={showBackgroundEvents}
      onClick={onToggleBackground}
      className={`${toolbarButton} ${showBackgroundEvents ? `border ${CHOICE_ON}` : CHOICE_OFF}`}
    >
      <Layers strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
      <span className="hidden sm:inline">{language === 'ar' ? 'مواعيد النظام' : 'System items'}</span>
      <span className="sm:hidden">{language === 'ar' ? 'النظام' : 'System'}</span>
    </button>
  </div>
);

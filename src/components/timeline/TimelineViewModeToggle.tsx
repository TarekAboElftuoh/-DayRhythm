import React from 'react';
import { m } from 'framer-motion';
import { LayoutGrid, List } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { SPRING_SNAPPY } from './types';
import type { TimelineViewMode } from './useTimelineViewMode';

interface Props {
  viewMode: TimelineViewMode;
  language: AppLanguage;
  onChange: (next: TimelineViewMode) => void;
  className?: string;
}

/** Today's list / grid switch. */
export const TimelineViewModeToggle: React.FC<Props> = ({ viewMode, language, onChange, className = '' }) => (
  <div role="group" className={`glass-pill inline-flex items-center h-11 px-0.5 text-[11px] sm:text-xs font-semibold shrink-0 ${className}`}>
    {([['list', List, language === 'ar' ? 'القائمة' : 'Today List'], ['grid', LayoutGrid, language === 'ar' ? 'الشبكة' : 'Edit in Grid']] as const).map(([viewKey, Icon, label]) => (
      <button
        key={viewKey} type="button" aria-pressed={viewMode === viewKey} onClick={() => onChange(viewKey)}
        className={`dr-press dr-press--chip relative inline-flex justify-center min-w-11 items-center gap-1 sm:gap-1.5 rounded-full px-2 sm:px-3 py-1 min-h-11 whitespace-nowrap cursor-pointer transition-colors ${viewMode === viewKey ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)] hover:text-ink'}`}
      >
        {viewMode === viewKey && <m.span layoutId="timeline-view-pill" transition={SPRING_SNAPPY} className="absolute inset-0 rounded-full glass-pill-active" />}
        <Icon className="relative w-3.5 h-3.5 shrink-0 max-sm:hidden" />
        <span className="relative">{label}</span>
      </button>
    ))}
  </div>
);

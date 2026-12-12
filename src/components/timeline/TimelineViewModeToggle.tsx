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
}

/** Today's list / grid switch. */
export const TimelineViewModeToggle: React.FC<Props> = ({ viewMode, language, onChange }) => (
  <div role="group" className="glass-pill inline-flex items-center p-0.5 text-[11px] sm:text-xs font-semibold shrink-0">
    {([['list', List, language === 'ar' ? 'عرض القائمة' : 'Today List'], ['grid', LayoutGrid, language === 'ar' ? 'الشبكة' : 'Edit in Grid']] as const).map(([viewKey, Icon, label]) => (
      <button
        key={viewKey} type="button" aria-pressed={viewMode === viewKey} onClick={() => onChange(viewKey)}
        className={`relative inline-flex items-center gap-1 sm:gap-1.5 rounded-full px-2 sm:px-3 py-1 max-sm:min-h-11 whitespace-nowrap cursor-pointer transition-colors ${viewMode === viewKey ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
      >
        {viewMode === viewKey && <m.span layoutId="timeline-view-pill" transition={SPRING_SNAPPY} className="absolute inset-0 rounded-full glass-pill-active" />}
        <Icon className="relative w-3.5 h-3.5 shrink-0" />
        <span className="relative">{label}</span>
      </button>
    ))}
  </div>
);

import React from 'react';
import { LayoutGrid, List } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { SegmentPill, SteadyLabel } from '../ui/SegmentedTabs';
import { haptic } from '../../services/hapticBridge';
import type { TimelineViewMode } from './useTimelineViewMode';

interface Props {
  viewMode: TimelineViewMode;
  language: AppLanguage;
  onChange: (next: TimelineViewMode) => void;
  className?: string;
}

/** Today's list / grid switch. */
export const TimelineViewModeToggle: React.FC<Props> = ({ viewMode, language, onChange, className = '' }) => (
  <div role="group" className={`inline-flex items-center h-11 rounded-xl border border-hairline bg-well dr-phone-meta text-[13px] font-medium shrink-0 ${className}`}>
    {([['list', List, language === 'ar' ? 'القائمة' : 'List'], ['grid', LayoutGrid, language === 'ar' ? 'الشبكة' : 'Grid']] as const).map(([viewKey, Icon, label]) => (
      <button
        key={viewKey} type="button" aria-pressed={viewMode === viewKey} onClick={() => { if (viewMode !== viewKey) haptic('tick'); onChange(viewKey); }}
        className={`dr-press relative inline-flex justify-center min-w-11 items-center gap-1 sm:gap-1.5 rounded-xl px-2 sm:px-3 py-1 min-h-11 whitespace-nowrap cursor-pointer transition-colors ${viewMode === viewKey ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)] hover:text-ink'}`}
      >
        {viewMode === viewKey && <SegmentPill layoutId="timeline-view-pill" className="rounded-[10px]" />}
        <Icon className="relative w-3.5 h-3.5 shrink-0 max-sm:hidden" />
        <SteadyLabel active={viewMode === viewKey}>{label}</SteadyLabel>
      </button>
    ))}
  </div>
);

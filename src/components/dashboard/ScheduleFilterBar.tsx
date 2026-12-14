import React from 'react';
import { m } from 'framer-motion';
import { RotateCcw, Trash2 } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { FluentEmoji } from '../FluentEmoji';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';
import { ScheduleToolbarSlot } from './ScheduleToolbarSlot';

interface Props {
  d: DashboardController;
  setTarget: React.RefCallback<HTMLDivElement>;
}

export const ScheduleFilterBar: React.FC<Props> = ({ d, setTarget }) => {
  const {
    language, onRestoreBlock, onRestoreAllDeleted, showTrash,
    setShowTrash, timelineFilter, setTimelineFilter, deletedBlocks, nonRoutineUpcomingEvents,
  } = d;
  const tabs = [
    { id: 'today', label: 'اليوم', count: 0 },
    { id: 'tomorrow', label: 'غدًا', count: 0 },
    { id: 'special', label: 'المميز', count: nonRoutineUpcomingEvents.length },
    { id: 'done', label: 'المنتهي', count: 0 },
  ] as const;
  return (
    <>
      <div className="mt-2 flex flex-col gap-2" role="group" aria-label="أدوات الجدول">
        <div className="flex items-center gap-2">
          <div role="tablist" aria-label="تصفية الجدول" className="grid flex-1 grid-cols-4 min-w-0 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] sun:border-hairline">
            {tabs.map((tab) => {
              const active = timelineFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTimelineFilter(tab.id)}
                  className={`dr-press dr-press--chip px-1 sm:px-3 relative flex flex-wrap min-h-11 min-w-11 items-center justify-center gap-x-1 rounded-xl py-1 text-xs md:text-sm cursor-pointer transition-colors whitespace-nowrap select-none ${active ? 'text-[var(--dr-aqua)] font-semibold' : 'font-medium text-[var(--text-muted)] hover:text-ink sun:hover:bg-[var(--sun-hover)]'}`}
                >
                  {active && (
                    <m.span
                      layoutId="schedule-filter-pill"
                      layoutDependency={timelineFilter}
                      transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                      className="pointer-events-none absolute inset-0 rounded-xl border border-[var(--dr-aqua)]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                  {tab.count > 0 && <bdi dir="ltr" className="relative z-10 font-mono-tabular text-xs">{tab.count}</bdi>}
                </button>
              );
            })}
          </div>
          {deletedBlocks.length > 0 && (
            <GlassButton variant="pill" size="icon" aria-label={`المحذوفات (${deletedBlocks.length})`} title="المحذوفات" aria-expanded={showTrash} onClick={() => setShowTrash((v) => !v)} className="relative size-11 shrink-0 overflow-visible rounded-full!">
              <Trash2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
              <bdi dir="ltr" aria-hidden="true" className="absolute -top-1 start-0 min-w-4 h-4 px-1 rounded-full bg-well sun:bg-[var(--bg-surface)] border border-hairline text-[11px] leading-4 text-center font-mono-tabular text-ink">
                {deletedBlocks.length}
              </bdi>
            </GlassButton>
          )}
        </div>
        <ScheduleToolbarSlot setTarget={setTarget} />
      </div>

      {showTrash && deletedBlocks.length > 0 && (
        <div className="mt-3 rounded-xl border border-hairline bg-well sun:bg-[var(--bg-surface)] p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-ink">محذوفات اليوم</span>
            <GlassButton variant="ghost" size="sm" onClick={onRestoreAllDeleted}>استعادة الكل</GlassButton>
          </div>
          <div className="flex flex-wrap gap-2">
            {deletedBlocks.map((b) => (
              <GlassButton key={b.id} size="sm" onClick={() => onRestoreBlock(b.id)}>
                <FluentEmoji emoji={b.emojiPair} size={16} />
                <bdi dir="ltr" className="font-mono-tabular text-[var(--text-muted)]">{formatMinutes12h(b.startMin, language)}</bdi>
                <RotateCcw strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
              </GlassButton>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

import React from 'react';
import { m } from 'framer-motion';
import { RotateCcw, Trash2 } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { FluentEmoji } from '../FluentEmoji';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';

/** Schedule filters, trash button and drawer, and the signed-out prompt. */
export const ScheduleFilterBar: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, useOfflineDemo, onToggleOfflineDemo, onRestoreBlock, onRestoreAllDeleted, calendarConnected, showTrash,
    setShowTrash, timelineFilter, setTimelineFilter, deletedBlocks, nonRoutineUpcomingEvents, dayTimelineModel,
  } = d;
  const unplaced = dayTimelineModel.unplacedBlocks.length;
  const tabs = [
    { id: 'today', label: 'اليوم', count: 0 },
    { id: 'tomorrow', label: 'غداً', count: 0 },
    { id: 'special', label: 'المميز', count: nonRoutineUpcomingEvents.length },
    { id: 'done', label: 'المنتهي', count: 0 },
  ] as const;
  return (
    <>
      <div className="mt-2.5 flex items-center gap-1.5">
        <div role="tablist" aria-label="تصفية الجدول" className="grid grid-cols-4 flex-1 min-w-0 p-0.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] [html.theme-sun_&]:border-[var(--sun-hairline)]">
          {tabs.map((tab) => {
            const active = timelineFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTimelineFilter(tab.id)}
                className={`px-1 sm:px-3 relative flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-xl py-1 text-xs md:text-sm cursor-pointer transition-colors whitespace-nowrap select-none ${active ? 'text-[var(--dr-aqua)] font-semibold' : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] [html.theme-sun_&]:hover:bg-[var(--sun-hover)]'}`}
              >
                {active && (
                  <m.span
                    layoutId="schedule-filter-pill"
                    layoutDependency={timelineFilter}
                    transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                    className="pointer-events-none absolute inset-0 rounded-xl bg-[var(--dr-aqua)]/12 border border-[var(--dr-aqua)]/25"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
                {tab.count > 0 && <bdi className="relative z-10 font-mono-tabular text-xs opacity-75">{tab.count}</bdi>}
                {tab.id === 'today' && unplaced > 0 && (
                  <span aria-label={`${unplaced} عناصر تحتاج توظيف`} className="relative z-10 px-1.5 py-0.2 rounded-full bg-amber-400/20 text-amber-300 [html.theme-sun_&]:text-amber-800 text-xs font-mono-tabular font-bold">
                    {unplaced}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {deletedBlocks.length > 0 && (
          <GlassButton size="icon" aria-label={`المحذوفات (${deletedBlocks.length})`} title="المحذوفات" onClick={() => setShowTrash((v) => !v)} className="relative shrink-0 overflow-visible">
            <Trash2 strokeWidth={1.75} className="w-4 h-4" />
            <span className="absolute -top-1 -start-1 min-w-[16px] h-4 px-1 rounded-full bg-black [html.theme-sun_&]:bg-[var(--bg-surface)] border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[10px] leading-4 text-center font-mono-tabular text-[var(--text-primary)]">
              {deletedBlocks.length}
            </span>
          </GlassButton>
        )}
      </div>

      {showTrash && deletedBlocks.length > 0 && (
        <div className="mt-3 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-[var(--bg-surface)] p-3.5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">محذوفات اليوم</span>
            <GlassButton variant="ghost" size="sm" onClick={onRestoreAllDeleted}>استعادة الكل</GlassButton>
          </div>
          <div className="flex flex-wrap gap-2">
            {deletedBlocks.map((b) => (
              <GlassButton key={b.id} size="sm" onClick={() => onRestoreBlock(b.id)}>
                <FluentEmoji emoji={b.emojiPair} size={16} />
                <bdi className="font-mono-tabular text-[var(--text-muted)]">{formatMinutes12h(b.startMin, language)}</bdi>
                <RotateCcw strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
              </GlassButton>
            ))}
          </div>
        </div>
      )}

      {!calendarConnected && !useOfflineDemo && (
        <div className="mt-4 rounded-xl border border-dashed border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-[var(--bg-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[var(--text-primary)]">سجّل الدخول بحساب <bdi dir="ltr">Google</bdi> لعرض جدولك ومهامك الفعلية.</div>
          <GlassButton size="sm" onClick={onToggleOfflineDemo}>عرض نموذج مؤقت</GlassButton>
        </div>
      )}
    </>
  );
};

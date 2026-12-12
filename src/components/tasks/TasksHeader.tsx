import React, { useState } from 'react';
import { m } from 'framer-motion';
import { History, Search, SlidersHorizontal, X } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import type { TaskRolloverMode } from '../../types/rhythm/dayTask';
import { GlassButton } from '../ui/GlassButton';
import type { TaskView } from './taskTypes';
import { TASK_VIEWS } from './useTasksView';

const VIEW_LABEL: Record<TaskView, string> = { today: 'اليوم', upcoming: 'القادم', all: 'الكل', done: 'المنجزة' };
const ROLLOVER: ReadonlyArray<{ mode: TaskRolloverMode; label: string }> = [
  { mode: 'tray', label: 'صامتة في الدرج' },
  { mode: 'keep_time', label: 'نفس الساعة' },
  { mode: 'unschedule', label: 'بدون ساعة' },
];

const tool = (on: boolean) =>
  `relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border cursor-pointer transition-colors ${
    on
      ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
      : 'border-[var(--border-locked)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
  }`;

export const TasksHeader: React.FC<{
  view: TaskView;
  counts: { today: number; upcoming: number };
  onView: (view: TaskView) => void;
  query: string;
  onQuery: (query: string) => void;
  filterOpen: boolean;
  filterCount: number;
  onToggleFilter: () => void;
  rolloverMode: TaskRolloverMode;
  onRolloverMode: (mode: TaskRolloverMode) => void;
}> = (p) => {
  const [searching, setSearching] = useState(() => p.query !== '');
  const [rolloverOpen, setRolloverOpen] = useState(false);
  const closeSearch = () => { setSearching(false); p.onQuery(''); };
  useBackPressHandler(searching, closeSearch, 'tab');
  useBackPressHandler(rolloverOpen, () => setRolloverOpen(false), 'sheet');

  const quietCount = (v: TaskView): number => (v === 'today' ? p.counts.today : v === 'upcoming' ? p.counts.upcoming : 0);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="عرض المهام" className="flex min-w-[216px] flex-1 rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] p-0.5">
          {TASK_VIEWS.map((view) => {
            const on = p.view === view;
            const count = quietCount(view);
            return (
              <GlassButton
                key={view}
                variant={on ? 'pill-active' : 'pill'}
                size="sm"
                role="tab"
                aria-selected={on}
                onClick={() => { haptic('tick'); p.onView(view); }}
                className={`relative overflow-visible min-w-0 flex-1 sm:min-h-[44px]! px-1! gap-1! whitespace-nowrap border-0 bg-transparent bg-none shadow-none ${on ? 'font-semibold' : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
              >
                {on && (
                  <m.span
                    aria-hidden="true"
                    layoutId="tasks-view-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                    className="pointer-events-none absolute inset-0 rounded-xl border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 [html.theme-sun_&]:border-[var(--sun-accent-line)] [html.theme-sun_&]:bg-[var(--sun-accent-wash-strong)]"
                  />
                )}
                <span className="relative z-10">{VIEW_LABEL[view]}</span>
                {count > 0 && <bdi dir="ltr" className="relative z-10 font-mono-tabular text-[11px] opacity-60">{count}</bdi>}
              </GlassButton>
            );
          })}
        </div>
        <div className="ms-auto flex shrink-0 gap-1">
          <button type="button" aria-label="بحث" aria-expanded={searching} onClick={() => (searching ? closeSearch() : setSearching(true))} className={tool(searching)}>
            <Search strokeWidth={1.75} className="h-4 w-4" />
          </button>
          <button type="button" aria-label="تصفية وترتيب" aria-expanded={p.filterOpen} onClick={p.onToggleFilter} className={tool(p.filterOpen || p.filterCount > 0)}>
            <SlidersHorizontal strokeWidth={1.75} className="h-4 w-4" />
            {p.filterCount > 0 && <span className="absolute top-1 end-1 font-mono-tabular text-[10px]"><bdi dir="ltr">{p.filterCount}</bdi></span>}
          </button>
          <button type="button" aria-label="ترحيل المهام المتأخرة" aria-expanded={rolloverOpen} onClick={() => setRolloverOpen((v) => !v)} className={tool(rolloverOpen)}>
            <History strokeWidth={1.75} className="h-4 w-4" />
          </button>
        </div>
      </div>

      {rolloverOpen && (
        <div role="radiogroup" aria-label="عند ترحيل مهمة" className="rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] p-2">
          <p className="px-1 pb-1 text-xs text-[var(--text-muted)]">المهمة المُرحّلة تفضل:</p>
          <div className="flex gap-1">
            {ROLLOVER.map((r) => (
              <button
                key={r.mode}
                type="button"
                role="radio"
                aria-checked={p.rolloverMode === r.mode}
                onClick={() => { haptic('tick'); p.onRolloverMode(r.mode); setRolloverOpen(false); }}
                className={`min-h-[44px] min-w-0 flex-1 rounded-lg border px-1 text-xs cursor-pointer transition-colors ${
                  p.rolloverMode === r.mode ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 font-semibold text-[var(--dr-aqua)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {searching && (
        <div className="flex items-center gap-1 rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] ps-3 focus-within:border-[var(--dr-aqua)]">
          <input
            type="search"
            autoFocus
            value={p.query}
            onChange={(e) => p.onQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); closeSearch(); } }}
            placeholder="ابحث في المهام والملاحظات"
            aria-label="بحث في المهام"
            className="min-h-[44px] min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          <button type="button" aria-label="إغلاق البحث" onClick={closeSearch} className="flex min-h-[44px] min-w-[44px] items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors">
            <X strokeWidth={1.75} className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};

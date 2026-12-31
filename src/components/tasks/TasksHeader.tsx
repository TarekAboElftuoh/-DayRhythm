import React, { useState } from 'react';
import { History, Search, SlidersHorizontal, X } from 'lucide-react';
import { Reveal } from '../ui/Reveal';
import { SegmentPill, SteadyLabel } from '../ui/SegmentedTabs';
import { haptic } from '../../services/hapticBridge';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import type { TaskRolloverMode } from '../../types/rhythm/dayTask';
import type { TaskView } from './taskTypes';
import { TASK_VIEWS } from './useTasksView';

const VIEW_LABEL: Record<TaskView, string> = { today: 'اليوم', upcoming: 'القادم', all: 'الكل', done: 'المنجزة' };
const ROLLOVER: ReadonlyArray<{ mode: TaskRolloverMode; label: string }> = [
  { mode: 'tray', label: 'في الوارد' },
  { mode: 'keep_time', label: 'الوقت نفسه' },
  { mode: 'unschedule', label: 'بلا وقت' },
];

const tool = (on: boolean) =>
  `dr-press relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border cursor-pointer transition-colors ${
    on
      ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
      : 'border-[var(--border-locked)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-ink'
  }`;

export const TasksHeader: React.FC<{
  view: TaskView;
  counts: { today: number; upcoming: number };
  onView: (view: TaskView) => void;
  query: string;
  onQuery: (query: string) => void;
  filterRef: React.RefObject<HTMLButtonElement | null>;
  filterOpen: boolean;
  filterCount: number;
  onToggleFilter: () => void;
  rolloverMode: TaskRolloverMode;
  onRolloverMode: (mode: TaskRolloverMode) => void;
  /** Today's capacity: beside the tools on a phone, under the tabs on a wide card. */
  summary?: React.ReactNode;
}> = (p) => {
  const [searching, setSearching] = useState(() => p.query !== '');
  const [rolloverOpen, setRolloverOpen] = useState(false);
  const closeSearch = () => { setSearching(false); p.onQuery(''); };
  useBackPressHandler(searching, closeSearch, 'tab');
  useBackPressHandler(rolloverOpen, () => setRolloverOpen(false), 'sheet');

  const quietCount = (v: TaskView): number => (v === 'today' ? p.counts.today : v === 'upcoming' ? p.counts.upcoming : 0);

  return (
    <div className="@container space-y-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
        <div role="tablist" aria-label="عرض المهام" className="col-span-2 grid min-w-0 grid-cols-4 rounded-xl border @min-[364px]:col-span-1 border-[var(--border-subtle)] sun:border-hairline bg-[var(--bg-surface)]">
          {TASK_VIEWS.map((view) => {
            const on = p.view === view;
            const count = quietCount(view);
            return (
              <button
                key={view}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => { if (!on) haptic('tick'); p.onView(view); }}
                className={`dr-press relative flex min-h-[44px] min-w-11 items-center justify-center gap-1 whitespace-nowrap rounded-xl dr-phone-meta text-xs font-medium cursor-pointer transition-colors ${
                  on ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)] hover:text-ink'
                }`}
              >
                {on && <SegmentPill layoutId="tasks-view-pill" layoutDependency={p.view} className="rounded-[10px]" />}
                <SteadyLabel active={on}>{VIEW_LABEL[view]}</SteadyLabel>
                {count > 0 && <span className="relative z-10 font-mono-tabular dr-phone-meta text-[11px]"><bdi dir="ltr">{count}</bdi></span>}
              </button>
            );
          })}
        </div>
        <div className="col-start-2 row-start-2 ms-auto flex shrink-0 gap-1 @min-[364px]:row-start-1">
          <button type="button" aria-label="بحث" aria-expanded={searching} onClick={() => (searching ? closeSearch() : setSearching(true))} className={tool(searching)}>
            <Search strokeWidth={1.75} className="h-4 w-4" />
          </button>
          <button ref={p.filterRef} type="button" aria-label="تصفية وترتيب" aria-expanded={p.filterOpen} onClick={p.onToggleFilter} className={tool(p.filterOpen || p.filterCount > 0)}>
            <SlidersHorizontal strokeWidth={1.75} className="h-4 w-4" />
            {p.filterCount > 0 && <span className="absolute top-1 end-1 font-mono-tabular dr-phone-meta text-[11px]"><bdi dir="ltr">{p.filterCount}</bdi></span>}
          </button>
          <button type="button" aria-label="ترحيل المهام المتأخرة" aria-expanded={rolloverOpen} onClick={() => setRolloverOpen((v) => !v)} className={tool(rolloverOpen)}>
            <History strokeWidth={1.75} className="h-4 w-4" />
          </button>
        </div>
        <div className="col-start-1 row-start-2 min-w-0 empty:hidden @min-[364px]:col-span-2">
          <Reveal show={Boolean(p.summary)}>{p.summary}</Reveal>
        </div>
      </div>

      <Reveal show={rolloverOpen} className="-mt-2">
        <div role="radiogroup" aria-label="عند ترحيل مهمة" className="mt-2 rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] p-2">
          <p className="px-1 pb-1 dr-phone-meta text-xs text-[var(--text-muted)]">عند ترحيل مهمة</p>
          <div className="flex gap-1">
            {ROLLOVER.map((r) => (
              <button
                key={r.mode}
                type="button"
                role="radio"
                aria-checked={p.rolloverMode === r.mode}
                onClick={() => { haptic('tick'); p.onRolloverMode(r.mode); setRolloverOpen(false); }}
                className={`dr-press min-h-[44px] min-w-0 flex-1 rounded-lg border px-1 dr-phone-meta text-xs cursor-pointer transition-colors ${
                  p.rolloverMode === r.mode ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 font-semibold text-[var(--dr-aqua)]' : 'border-transparent text-[var(--text-muted)] hover:text-ink'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </Reveal>

      <Reveal show={searching} className="-mt-2">
        <div className="mt-2 flex items-center gap-1 rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] ps-3 focus-within:border-[var(--dr-aqua)]">
          <input
            type="search"
            autoFocus
            value={p.query}
            onChange={(e) => p.onQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); closeSearch(); } }}
            placeholder="ابحث في المهام والملاحظات"
            aria-label="بحث في المهام"
            className="min-h-[44px] min-w-0 flex-1 bg-transparent dr-phone-body text-sm text-ink placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:shadow-none! [&::-webkit-search-cancel-button]:hidden"
          />
          <button type="button" aria-label="إغلاق البحث" onClick={closeSearch} className="dr-press flex min-h-[44px] min-w-[44px] items-center justify-center text-[var(--text-muted)] hover:text-ink cursor-pointer transition-colors">
            <X strokeWidth={1.75} className="h-4 w-4" />
          </button>
        </div>
      </Reveal>
    </div>
  );
};

import React, { useEffect } from 'react';
import { GlassSwitch } from '../ui/GlassSwitch';
import { haptic } from '../../services/hapticBridge';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import type { TaskPriority } from '../../types/rhythm/dayTask';
import { ListStrip } from './ListStrip';
import type { TaskFilters } from './taskTypes';
import { PRIORITY_HEX, PRIORITY_LABEL } from './taskScrub';

const PRIORITIES: ReadonlyArray<TaskPriority | null> = [null, 'high', 'medium', 'low'];

/** Anchored under the header; the parent must be `relative`. */
export const TaskFilterPopover: React.FC<{
  filters: TaskFilters;
  onChange: (changes: Partial<Omit<TaskFilters, 'query'>>) => void;
  onClose: () => void;
  lists: string[];
  counts: Record<string, number>;
  total: number;
  onAdd: (name: string) => void;
  onRename: (from: string, to: string) => void;
  onRemove: (name: string) => void;
}> = ({ filters, onChange, onClose, lists, counts, total, onAdd, onRename, onRemove }) => {
  useBackPressHandler(true, onClose, 'sheet');
  useEffect(() => {
    // A list name being typed owns its own Escape.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 z-20" onClick={onClose} />
      <div role="dialog" aria-label="تصفية المهام" className="absolute inset-x-0 top-full z-30 mt-1 space-y-2 rounded-2xl border border-white/15 bg-zinc-900 p-3 shadow-[0_12px_32px_rgba(0,0,0,0.5)]">
        <div className="flex gap-1" role="radiogroup" aria-label="الأولوية">
          {PRIORITIES.map((priority) => {
            const on = filters.priority === priority;
            return (
              <button
                key={priority ?? 'any'}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => { haptic('tick'); onChange({ priority }); }}
                className={`flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                  on ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/12 text-[var(--dr-aqua)]' : 'border-white/15 text-zinc-400'
                }`}
              >
                {priority && <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: PRIORITY_HEX[priority] }} />}
                {priority ? PRIORITY_LABEL[priority] : 'كلها'}
              </button>
            );
          })}
        </div>
        <ListStrip
          lists={lists}
          counts={counts}
          total={total}
          active={filters.listId ?? 'all'}
          onSelect={(id) => onChange({ listId: id === 'all' ? null : id })}
          onAdd={onAdd}
          onRename={onRename}
          onRemove={onRemove}
        />
        <div className="flex min-h-[44px] items-center justify-between gap-2">
          <span id="task-hide-done" className="text-xs text-zinc-300">إخفاء المنجزة</span>
          <span className="flex min-h-[44px] min-w-[44px] items-center justify-center">
            <GlassSwitch checked={filters.hideCompleted} onChange={(hideCompleted) => onChange({ hideCompleted })} ariaLabelledBy="task-hide-done" />
          </span>
        </div>
      </div>
    </>
  );
};

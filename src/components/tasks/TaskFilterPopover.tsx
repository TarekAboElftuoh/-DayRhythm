import React, { useEffect } from 'react';
import { haptic } from '../../services/hapticBridge';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import type { TaskPriority } from '../../types/rhythm/dayTask';
import { ListStrip } from './ListStrip';
import type { TaskFilters, TaskSort } from './taskTypes';
import { PRIORITY_HEX, PRIORITY_LABEL } from './taskScrub';

const PRIORITIES: ReadonlyArray<TaskPriority | null> = [null, 'high', 'medium', 'low'];
const SORTS: ReadonlyArray<{ value: TaskSort; label: string }> = [
  { value: 'due', label: 'الأقرب موعداً' },
  { value: 'priority', label: 'الأولوية' },
  { value: 'created', label: 'الأحدث إضافة' },
];

/** Anchored under the header; the parent must be `relative`. */
export const TaskFilterPopover: React.FC<{
  filters: TaskFilters;
  onChange: (changes: Partial<Omit<TaskFilters, 'query'>>) => void;
  sort: TaskSort;
  onSort: (sort: TaskSort) => void;
  sortDisabled?: boolean;
  onClose: () => void;
  lists: string[];
  counts: Record<string, number>;
  total: number;
  onAdd: (name: string) => void;
  onRename: (from: string, to: string) => void;
  onRemove: (name: string) => void;
}> = ({ filters, onChange, sort, onSort, sortDisabled = false, onClose, lists, counts, total, onAdd, onRename, onRemove }) => {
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
      <div role="dialog" aria-label="تصفية وترتيب المهام" className="glass-elevated absolute inset-x-0 top-full z-30 mt-1 space-y-2.5 rounded-2xl border p-3">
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
                className={`flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                  on ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/12 text-[var(--dr-aqua)]' : 'border-[var(--border-locked)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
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
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--text-muted)]">الترتيب</p>
          <div className="flex gap-1" role="radiogroup" aria-label="الترتيب">
            {SORTS.map((item) => {
              const on = sort === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={sortDisabled}
                  onClick={() => { haptic('tick'); onSort(item.value); }}
                  className={`flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-xl border px-1.5 text-xs transition-colors ${
                    sortDisabled
                      ? 'cursor-not-allowed border-[var(--border-locked)] text-[var(--text-muted)] opacity-40'
                      : on
                        ? 'cursor-pointer border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/12 font-semibold text-[var(--dr-aqua)]'
                        : 'cursor-pointer border-[var(--border-locked)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
};

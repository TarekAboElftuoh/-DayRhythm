import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { m, useIsPresent } from 'framer-motion';
import { useModalMotion } from '../ui/modalMotion';
import { haptic } from '../../services/hapticBridge';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import type { TaskPriority } from '../../types/rhythm/dayTask';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { ListStrip } from './ListStrip';
import type { TaskFilters, TaskSort } from './taskTypes';
import { PRIORITY_HEX, PRIORITY_LABEL } from './taskScrub';

const PRIORITIES: ReadonlyArray<TaskPriority | null> = [null, 'high', 'medium', 'low'];
const SORTS: ReadonlyArray<{ value: TaskSort; label: string }> = [
  { value: 'due', label: 'أقرب موعد' },
  { value: 'priority', label: 'الأولوية' },
  { value: 'created', label: 'أحدث إضافة' },
];

export const TaskFilterPopover: React.FC<{
  panelRef: React.RefObject<HTMLDivElement | null>;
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
}> = ({ panelRef, filters, onChange, sort, onSort, sortDisabled = false, onClose, lists, counts, total, onAdd, onRename, onRemove }) => {
  // False while the parent AnimatePresence plays the exit: hand back focus, input and Back at once.
  const isPresent = useIsPresent();
  const { backdrop: fade } = useModalMotion();
  useBackPressHandler(isPresent, onClose, 'sheet');
  useEffect(() => {
    if (!isPresent) return;
    const previousFocus = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [panelRef, isPresent]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      <m.div
        {...fade}
        aria-hidden="true"
        className={`fixed inset-0 z-40 bg-[var(--backdrop-scrim)] ${isPresent ? '' : 'pointer-events-none'}`}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-filter-heading"
        dir="rtl"
        tabIndex={-1}
        inert={!isPresent}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) {
            e.stopPropagation();
            onClose();
          }
          if (e.key !== 'Tab') return;
          const controls = e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)');
          const first = controls[0];
          const last = controls[controls.length - 1];
          const focused = document.activeElement;
          if (e.shiftKey && (focused === first || focused === e.currentTarget)) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && focused === last) {
            e.preventDefault();
            first?.focus();
          }
        }}
        className="fixed z-[41] w-[min(24rem,calc(100vw-56px))] outline-none"
      >
        {/* Fade sits inside: the positioning hook owns the wrapper's opacity. */}
        <m.div
          {...fade}
          className="max-h-[calc(100dvh-56px)] space-y-3 overflow-y-auto overscroll-contain rounded-2xl border border-[var(--dr-hairline)] bg-[var(--dr-modal-surface)] p-3 text-ink"
        >
        <div className="flex items-center gap-2">
          <h2 id="task-filter-heading" className="dr-phone-title text-sm font-semibold">تصفية المهام وترتيبها</h2>
          <ModalCloseButton onClose={onClose} />
        </div>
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
                className={`dr-press flex min-h-11 min-w-11 flex-1 items-center justify-center gap-1 rounded-xl border dr-phone-meta text-xs cursor-pointer transition-colors ${
                  on ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]' : 'border-[var(--border-locked)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-ink'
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
        <div className="space-y-1">
          <p className="dr-phone-meta text-xs font-medium text-[var(--text-muted)]">الترتيب</p>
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
                  className={`dr-press flex min-h-11 min-w-11 flex-1 items-center justify-center rounded-xl border px-1 dr-phone-meta text-xs transition-colors ${
                    sortDisabled
                      ? 'cursor-not-allowed border-[var(--border-locked)] bg-[var(--bg-surface)] text-[var(--text-muted)] opacity-40'
                      : on
                        ? 'cursor-pointer border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 font-semibold text-[var(--dr-aqua)]'
                        : 'cursor-pointer border-[var(--border-locked)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
        </m.div>
      </div>
    </>,
    document.body,
  );
};

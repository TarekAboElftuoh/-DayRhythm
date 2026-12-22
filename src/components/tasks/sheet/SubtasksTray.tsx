import React from 'react';
import { ListTodo } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import type { Subtask } from '../../../types/rhythm/dayTask';
import { SubtaskList } from '../SubtaskList';
import { taskSheetTokens } from './taskSheetTokens';

export interface SubtasksPillProps {
  count: number;
  open: boolean;
  onToggle: () => void;
}

/** Ghost pill for toggling subtasks in the tray pill bar. */
export const SubtasksPill: React.FC<SubtasksPillProps> = ({ count, open, onToggle }) => (
  <button
    type="button"
    aria-expanded={open || count > 0}
    onClick={() => {
      haptic('tick');
      onToggle();
    }}
    className={open || count > 0 ? taskSheetTokens.chipOn : taskSheetTokens.ghostPill}
  >
    <ListTodo strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    <span>
      {count > 0 ? (
        <>مهام فرعية (<bdi dir="ltr" className="font-mono-tabular">{count}</bdi>)</>
      ) : '+ مهام فرعية'}
    </span>
  </button>
);

export interface SubtasksTrayProps {
  subtasks: Subtask[];
  open: boolean;
  onChange: (next: Subtask[]) => void;
}

/** Pure-OLED subtasks tray; auto-expands whenever count > 0. */
export const SubtasksTray: React.FC<SubtasksTrayProps> = ({ subtasks, open, onChange }) => {
  if (!open && subtasks.length === 0) return null;

  return (
    <div className="space-y-3 py-3">
      <p className="dr-phone-meta text-xs font-medium text-[var(--text-muted)]">المهام الفرعية</p>
      <SubtaskList subtasks={subtasks} onChange={onChange} />
    </div>
  );
};

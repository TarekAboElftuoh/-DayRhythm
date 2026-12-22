import React from 'react';
import { Eye } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import type { TaskGridVisibility } from '../../types/rhythm/dayTask';
import { useDayTaskStore } from '../tasks/DayTaskStoreContext';
import { GridVisibilityPills } from '../tasks/sheet/GridVisibilityPills';

export interface TaskGridVisibilityRowProps {
  dayTaskId: string;
  onHide: () => void;
}

/** 1-tap grid visibility switcher inside BlockEditorSheet; closes sheet when hiding from main grid. */
export const TaskGridVisibilityRow: React.FC<TaskGridVisibilityRowProps> = ({ dayTaskId, onHide }) => {
  const store = useDayTaskStore();
  const task = store?.get(dayTaskId);
  if (!store || !task) return null;

  const current: TaskGridVisibility = task.gridVisibility ?? 'grid';

  const handleChange = (next: TaskGridVisibility) => {
    if (next === current) return;
    store.patch(task.id, { gridVisibility: next === 'grid' ? undefined : next });
    haptic('click');
    if (next === 'system' || next === 'hidden') onHide();
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 dr-phone-meta text-xs font-semibold text-[var(--text-primary)]">
        <Eye strokeWidth={1.75} className="h-4 w-4 text-[var(--dr-aqua)]" aria-hidden="true" />
        <span>الظهور على الشبكة</span>
      </div>
      <GridVisibilityPills value={current} onChange={handleChange} silent />
    </div>
  );
};

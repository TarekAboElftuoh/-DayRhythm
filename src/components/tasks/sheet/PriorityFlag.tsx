import React from 'react';
import { Flag } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import type { TaskPriority } from '../../../types/rhythm/dayTask';
import { PRIORITY_LABEL } from '../taskScrub';
import { sheetChip } from './taskSheetTokens';

const CYCLE: Record<TaskPriority, TaskPriority> = {
  medium: 'high',
  high: 'low',
  low: 'medium',
};

export interface PriorityFlagProps {
  priority: TaskPriority;
  onChange: (next: TaskPriority) => void;
}

/** 44x44 inline-end priority flag button cycling medium -> high -> low. */
export const PriorityFlag: React.FC<PriorityFlagProps> = ({ priority, onChange }) => {
  const tone = {
    high: 'fill-current text-[var(--status-danger)]',
    medium: 'text-[var(--status-warning)]',
    low: 'text-[var(--text-muted)]',
  }[priority];
  return (
    <button
      type="button"
      aria-label={`الأولوية: ${PRIORITY_LABEL[priority]}`}
      title={`الأولوية: ${PRIORITY_LABEL[priority]}`}
      onClick={() => {
        haptic('tick');
        onChange(CYCLE[priority]);
      }}
      className={sheetChip(priority !== 'medium')}
    >
      <Flag
        strokeWidth={1.75}
        className={`w-4 h-4 ${tone}`}
        aria-hidden="true"
      />
    </button>
  );
};

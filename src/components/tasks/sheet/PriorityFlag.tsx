import React from 'react';
import { Flag } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import type { TaskPriority } from '../../../types/rhythm/dayTask';
import { PRIORITY_HEX, PRIORITY_LABEL } from '../taskScrub';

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
  const color = PRIORITY_HEX[priority];
  return (
    <button
      type="button"
      aria-label={`الأولوية: ${PRIORITY_LABEL[priority]}`}
      title={`الأولوية: ${PRIORITY_LABEL[priority]}`}
      onClick={() => {
        haptic('tick');
        onChange(CYCLE[priority]);
      }}
      className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors duration-150 hover:bg-[var(--accent-primary)]/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)]/60"
    >
      <Flag
        strokeWidth={1.75}
        className="h-4 w-4"
        style={{ color, fill: priority === 'high' ? color : 'none' }}
        aria-hidden="true"
      />
    </button>
  );
};

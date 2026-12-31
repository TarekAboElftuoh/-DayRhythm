import React from 'react';
import { haptic } from '../../../services/hapticBridge';
import { SEGMENT_TRACK, SegmentButton } from '../../ui/SegmentButton';
import type { TaskGridVisibility } from '../../../types/rhythm/dayTask';

export interface GridVisibilityPillsProps {
  value: TaskGridVisibility;
  onChange: (next: TaskGridVisibility) => void;
  silent?: boolean;
}

const OPTIONS: ReadonlyArray<{
  value: TaskGridVisibility;
  label: string;
  ariaLabel: string;
}> = [
  {
    value: 'grid',
    label: 'على الشبكة',
    ariaLabel: 'على الشبكة — تظهر المهمة كموعد رئيسي',
  },
  {
    value: 'system',
    label: 'مع النظام',
    ariaLabel: 'مع النظام — تظهر فقط عند تفعيل مواعيد النظام',
  },
  {
    value: 'hidden',
    label: 'مخفية',
    ariaLabel: 'مخفية — لا تظهر على الشبكة وتبقى في المهام',
  },
];

/** 3-way OLED segmented control for a task's timeline grid visibility. */
export const GridVisibilityPills: React.FC<GridVisibilityPillsProps> = ({ value, onChange, silent }) => (
  <div
    role="radiogroup"
    aria-label="الظهور على الشبكة"
    className={SEGMENT_TRACK}
  >
    {OPTIONS.map((opt) => {
      const selected = value === opt.value;
      return (
        <SegmentButton
          key={opt.value}
          active={selected}
          layoutId="grid-visibility-pill"
          role="radio"
          aria-checked={selected}
          aria-label={opt.ariaLabel}
          onClick={() => {
            if (opt.value === value) return;
            if (!silent) haptic('tick');
            onChange(opt.value);
          }}
        >
          <span className="min-w-0 truncate">{opt.label}</span>
        </SegmentButton>
      );
    })}
  </div>
);

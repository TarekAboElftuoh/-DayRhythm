import React from 'react';
import { haptic } from '../../../services/hapticBridge';
import { sheetPill } from './taskSheetTokens';
import type { TaskGridVisibility } from '../../../types/rhythm/dayTask';

export interface GridVisibilityPillsProps {
  value: TaskGridVisibility;
  onChange: (next: TaskGridVisibility) => void;
  silent?: boolean;
  inTaskSheet?: boolean;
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
export const GridVisibilityPills: React.FC<GridVisibilityPillsProps> = ({ value, onChange, silent, inTaskSheet }) => (
  <div
    role="radiogroup"
    aria-label="الظهور على الشبكة"
    className={inTaskSheet
      ? 'grid grid-cols-3 gap-2'
      : 'grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-locked)] bg-[var(--bg-card-elevated)] p-1'}
  >
    {OPTIONS.map((opt) => {
      const selected = value === opt.value;
      return (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={selected}
          aria-label={opt.ariaLabel}
          onClick={() => {
            if (opt.value === value) return;
            if (!silent) haptic('tick');
            onChange(opt.value);
          }}
          className={inTaskSheet ? sheetPill(selected) : `dr-press flex min-h-11 min-w-0 cursor-pointer items-center justify-center rounded-lg border px-2 dr-phone-meta text-xs transition-[background-color,border-color,color] duration-150 ${
            selected
              ? 'border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/12 font-semibold text-[var(--dr-aqua)]'
              : 'border-transparent bg-[var(--bg-card-elevated)] font-medium text-[var(--text-muted)] hover:text-ink'
          }`}
        >
          <span className="min-w-0 truncate">{opt.label}</span>
        </button>
      );
    })}
  </div>
);

import React from 'react';
import { X } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { CreateEventDatePicker } from '../../dashboard/CreateEventDatePicker';
import { taskSheetTokens } from './taskSheetTokens';

export interface DeadlinePillProps {
  value: string | undefined;
  todayIso: string;
  onChange: (dueDate: string | undefined) => void;
}

/** "الموعد النهائي" pill opening CreateEventDatePicker directly, with 44x44 inline clear button when set. */
export const DeadlinePill: React.FC<DeadlinePillProps> = ({ value, todayIso, onChange }) => {
  const hasDate = Boolean(value);
  const pickerTone = hasDate
    ? '[&_button]:border-[var(--dr-aqua)] [&_button]:bg-[var(--dr-aqua)]/15 [&_button]:text-[var(--sun-accent-ink,var(--dr-aqua))]'
    : '[&_button]:border-[var(--border-locked)] [&_button]:bg-transparent [&_button]:text-[var(--text-muted)]';

  return (
    <div className="flex w-full min-w-0 items-center gap-1">
      <div className={`h-11 min-w-0 flex-1 [&>div]:h-full [&_button]:w-full [&_button]:rounded-xl [&_button]:px-1 [&_button_span]:min-w-0 [&_button_span]:truncate [&_button_svg]:shrink-0 ${pickerTone}`}>
        <CreateEventDatePicker
          tone="aqua"
          value={value ?? todayIso}
          todayIso={todayIso}
          label={hasDate ? undefined : 'موعد نهائي'}
          onPick={(iso) => {
            haptic('tick');
            onChange(iso);
          }}
        />
      </div>
      {hasDate && (
        <button
          type="button"
          aria-label="مسح الموعد النهائي"
          onClick={() => {
            haptic('tick');
            onChange(undefined);
          }}
          className={`${taskSheetTokens.chip} min-h-11 min-w-11 px-0`}
        >
          <X strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

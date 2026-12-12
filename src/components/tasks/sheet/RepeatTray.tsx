import React from 'react';
import type { TaskRecurrence } from '../../../types/rhythm/dayTask';
import { RecurrencePicker } from '../RecurrencePicker';

export interface RepeatTrayProps {
  value: TaskRecurrence | undefined;
  onChange: (rec: TaskRecurrence | undefined) => void;
  anchorIso: string;
  todayIso: string;
}

/** Recurrence tray hosting RecurrencePicker (weekly uses WeekdayPaintChips). */
export const RepeatTray: React.FC<RepeatTrayProps> = ({ value, onChange, anchorIso, todayIso }) => (
  <div className="py-3">
    <RecurrencePicker
      value={value}
      onChange={onChange}
      anchorIso={anchorIso}
      todayIso={todayIso}
    />
  </div>
);

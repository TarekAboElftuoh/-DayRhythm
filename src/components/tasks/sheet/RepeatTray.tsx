import React from 'react';
import type { TaskRecurrence } from '../../../types/rhythm/dayTask';
import { RecurrencePicker } from '../RecurrencePicker';
import { taskSheetTokens } from './taskSheetTokens';

export interface RepeatTrayProps {
  value: TaskRecurrence | undefined;
  onChange: (rec: TaskRecurrence | undefined) => void;
  anchorIso: string;
  todayIso: string;
}

/** Pure-OLED recurrence tray hosting RecurrencePicker (weekly uses WeekdayPaintChips). */
export const RepeatTray: React.FC<RepeatTrayProps> = ({ value, onChange, anchorIso, todayIso }) => (
  <div className={taskSheetTokens.tray}>
    <RecurrencePicker
      value={value}
      onChange={onChange}
      anchorIso={anchorIso}
      todayIso={todayIso}
    />
  </div>
);

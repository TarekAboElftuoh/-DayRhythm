import React from 'react';
import { LayoutGroup } from 'framer-motion';
import { CreateEventDatePicker } from '../../dashboard/CreateEventDatePicker';
import { DateScrubTrack } from '../ScrubTracks';

export interface AnyDateRowProps {
  id: string;
  dates: string[];
  value: string;
  todayIso: string;
  onChange: (iso: string) => void;
}

/** Quick date scrub track with inline 44x44 calendar trigger. `''` = no date. */
export const AnyDateRow: React.FC<AnyDateRowProps> = ({ id, dates, value, todayIso, onChange }) => (
  <div className="flex items-start gap-2">
    <div className="min-w-0 flex-1">
      <LayoutGroup id={id}>
        <DateScrubTrack dates={dates} value={value} onChange={onChange} />
      </LayoutGroup>
    </div>
    <div className="h-11 w-11 shrink-0 [&>div]:h-full [&_button]:rounded-xl [&_button]:border-[var(--border-locked)] [&_button]:bg-transparent [&_button]:text-[var(--text-muted)]" aria-label="اختر تاريخاً من التقويم">
      <CreateEventDatePicker tone="aqua" value={value || todayIso} todayIso={todayIso} onPick={onChange} label="" />
    </div>
  </div>
);

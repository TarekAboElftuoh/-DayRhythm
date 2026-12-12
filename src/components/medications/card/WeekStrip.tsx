import React from 'react';

export type WeekCellState = 'taken' | 'missed' | 'pending' | 'off';

export interface WeekCell {
  /** YYYY-MM-DD */
  dateIso: string;
  dayLabel: string;
  dayOfMonth: number;
  state: WeekCellState;
  isToday?: boolean;
}

export interface WeekStripProps {
  cells: ReadonlyArray<WeekCell>;
  /** Backfill tap: toggles that day. */
  onToggle: (dateIso: string) => void;
  className?: string;
}

const TONE: Record<WeekCellState, string> = {
  taken: 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]',
  missed: 'border-rose-400/40 bg-rose-400/10 text-rose-300 [html.theme-sun_&]:text-rose-800',
  pending: 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-transparent text-[var(--text-primary)]',
  off: 'border-transparent bg-white/5 text-[var(--text-muted)]',
};
const MARK: Record<WeekCellState, string> = { taken: '✓', missed: '✕', pending: '·', off: '–' };

/** 7-day backfill row. Each cell >= 44px tall. */
export function WeekStrip({ cells, onToggle, className = '' }: WeekStripProps): React.ReactElement {
  return (
    <div dir="rtl" className={`grid grid-cols-7 gap-1 ${className}`.trim()}>
      {cells.slice(0, 7).map((c) => (
        <button
          key={c.dateIso}
          type="button"
          disabled={c.state === 'off'}
          onClick={() => onToggle(c.dateIso)}
          aria-pressed={c.state === 'taken'}
          aria-label={`${c.dayLabel} ${c.dayOfMonth}`}
          className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg border text-[11px] transition-colors duration-150 disabled:cursor-default ${TONE[c.state]} ${c.isToday ? 'ring-1 ring-[var(--dr-aqua)]/60' : ''}`}
        >
          <span>{c.dayLabel}</span>
          <span className="text-xs font-semibold"><bdi dir="ltr">{MARK[c.state]}</bdi></span>
        </button>
      ))}
    </div>
  );
}

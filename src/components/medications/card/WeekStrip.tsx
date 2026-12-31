import React from 'react';
import { CalendarDays, Check, X } from 'lucide-react';
import { EmptyState } from '../../ui/EmptyState';

export type WeekCellState = 'taken' | 'missed' | 'skipped' | 'pending' | 'off';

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
  /** Doses taken today, "1/3"; shown while today is still open. */
  todayProgress?: string;
  className?: string;
}

const TONE: Record<WeekCellState, string> = {
  taken: 'dr-chosen text-[var(--dr-ink-on-wash)]',
  missed: 'border-rose-400/40 bg-rose-400/10 text-rose-300 sun:border-rose-700/40 sun:bg-rose-500/10 sun:text-rose-800',
  skipped: 'border-amber-400/40 bg-amber-400/10 text-amber-300 sun:border-amber-700/40 sun:bg-amber-500/10 sun:text-amber-800',
  pending: 'border-hairline bg-transparent text-ink',
  off: 'border-transparent bg-ink/5 text-[var(--text-muted)]',
};

function CellStateMark({ state }: { state: WeekCellState }): React.ReactElement {
  if (state === 'taken') return <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />;
  if (state === 'missed') return <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />;
  return <span aria-hidden="true">{state === 'pending' ? '·' : '–'}</span>;
}

/** 7-day backfill row. Each cell >= 44px tall. */
export function WeekStrip({ cells, onToggle, todayProgress, className = '' }: WeekStripProps): React.ReactElement {
  if (cells.length === 0) return <EmptyState icon={CalendarDays} title="لا سجل لهذا الأسبوع" />;
  return (
    <div dir="rtl" className={`grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-1 ${className}`.trim()}>
      {cells.slice(0, 7).map((c) => (
        <button
          key={c.dateIso}
          type="button"
          disabled={c.state === 'off'}
          onClick={() => onToggle(c.dateIso)}
          aria-pressed={c.state === 'taken'}
          aria-label={c.state === 'skipped' ? `${c.dayLabel} ${c.dayOfMonth} · متخطى، اضغط للتراجع` : `${c.dayLabel} ${c.dayOfMonth}${c.isToday && todayProgress ? ` · ${todayProgress} جرعات` : ''}`}
          className={`dr-press flex min-h-[44px] h-14 flex-col items-center justify-center gap-0.5 rounded-xl border dr-phone-meta text-[13px] cursor-pointer disabled:cursor-default ${c.isToday && c.state === 'pending' ? 'border-[var(--dr-control-rim)] bg-[var(--dr-aqua)]/6 font-bold! text-[var(--dr-ink-on-wash)]' : TONE[c.state]}`}
        >
          <span>{c.dayLabel}</span>
          <span className="sr-only"><bdi dir="ltr">{c.dayOfMonth}</bdi></span>
          <span className="inline-flex h-4 items-center justify-center text-[13px] font-semibold">
            {c.isToday && c.state === 'pending' && todayProgress ? <bdi dir="ltr">{todayProgress}</bdi> : <CellStateMark state={c.state} />}
          </span>
        </button>
      ))}
    </div>
  );
}

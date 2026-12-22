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
  className?: string;
}

const TONE: Record<WeekCellState, string> = {
  taken: 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]',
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
export function WeekStrip({ cells, onToggle, className = '' }: WeekStripProps): React.ReactElement {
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
          aria-label={c.state === 'skipped' ? `${c.dayLabel} ${c.dayOfMonth} · متخطى، اضغط للتراجع` : `${c.dayLabel} ${c.dayOfMonth}`}
          className={`dr-press dr-press--chip flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg border dr-phone-meta text-[11px] cursor-pointer disabled:cursor-default ${TONE[c.state]} ${c.isToday ? 'ring-1 ring-[var(--dr-aqua)]/60' : ''}`}
        >
          <span>{c.dayLabel}</span>
          <span className="sr-only"><bdi dir="ltr">{c.dayOfMonth}</bdi></span>
          <span className="inline-flex h-4 items-center justify-center dr-phone-meta text-xs font-semibold">
            <CellStateMark state={c.state} />
          </span>
        </button>
      ))}
    </div>
  );
}

import React from 'react';
import { Pill } from 'lucide-react';
import { EmptyState } from '../../ui/EmptyState';

export interface DoseChip {
  id: string;
  /** Pre-formatted 12h time. */
  timeLabel: string;
  taken: boolean;
  /** Fasting policy 'skip' removed this dose today. */
  skipped?: boolean;
}

export interface DoseChipsTodayProps {
  doses: ReadonlyArray<DoseChip>;
  onToggle: (id: string) => void;
  className?: string;
}

/** One-tap per-dose toggles for today. Skipped doses render muted + disabled. */
export function DoseChipsToday({ doses, onToggle, className = '' }: DoseChipsTodayProps): React.ReactElement {
  if (doses.length === 0) return <EmptyState icon={Pill} title="لا جرعات اليوم" />;
  return (
    <div dir="rtl" className={`flex flex-wrap gap-2 ${className}`.trim()}>
      {doses.map((d) => {
        const tone = d.skipped
          ? 'border-[var(--dr-hairline)] bg-white/5 [html.theme-sun_&]:bg-[var(--sun-hover)] text-[var(--text-muted)]'
          : d.taken
            ? 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
            : 'border-[var(--dr-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]';
        return (
          <button
            key={d.id}
            type="button"
            disabled={d.skipped}
            aria-pressed={d.taken}
            onClick={() => onToggle(d.id)}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full border px-4 text-sm cursor-pointer transition-colors duration-150 disabled:cursor-default ${tone}`}
          >
            <bdi className="tabular-nums">{d.timeLabel}</bdi>
            {(d.skipped || d.taken) && (
              <span className="text-xs">{d.skipped ? 'متخطى' : 'تم'}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

import React from 'react';
import { Check, Circle, Minus, Pill } from 'lucide-react';
import { EmptyState } from '../../ui/EmptyState';
import { TimeText } from '../../ui/TimeText';

export interface DoseChip {
  id: string;
  /** Pre-formatted 12h time. */
  timeLabel: string;
  originalLabel?: string;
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
    <div dir="rtl" className={`flex flex-wrap gap-1 ${className}`.trim()}>
      {doses.map((d) => {
        const tone = d.skipped
          ? 'border-hairline bg-ink/5 text-[var(--text-muted)]'
          : d.taken
            ? 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
            : 'border-[var(--dr-aqua)]/45 bg-[var(--bg-surface)] text-ink font-semibold';
        const Icon = d.skipped ? Minus : d.taken ? Check : Circle;
        return (
          <button
            key={d.id}
            type="button"
            disabled={d.skipped}
            aria-label={`${d.skipped ? 'جرعة متخطاة' : d.taken ? 'إلغاء تسجيل جرعة' : 'تسجيل جرعة'} ${d.timeLabel}${d.originalLabel ? `، الموعد الأصلي ${d.originalLabel}` : ''}`}
            aria-pressed={d.taken}
            onClick={() => onToggle(d.id)}
            className={`dr-press dr-press--chip inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-full border px-2 dr-phone-meta text-[13px] cursor-pointer disabled:cursor-default ${tone}`}
          >
            <Icon aria-hidden="true" className={`shrink-0 ${d.taken || d.skipped ? 'size-3' : 'size-3.5 text-[var(--dr-aqua)]'}`} />
            <span className="grid text-start"><TimeText className="tabular-nums" value={d.timeLabel} />
              {d.originalLabel && <span className="dr-phone-meta text-[13px] text-[var(--text-muted)]">الأصل <TimeText value={d.originalLabel} /></span>}
            </span>
            {d.skipped && <span className="dr-phone-meta text-[13px]">متخطى</span>}
          </button>
        );
      })}
    </div>
  );
}

import React from 'react';
import { AR_DAY_AFTER, arCount } from '../../../utils/arCount';

export interface StockGaugeProps {
  remaining: number;
  total: number;
  daysLeft: number;
  expanded?: boolean;
  className?: string;
}

function toneOf(daysLeft: number): { bar: string; label: string } {
  if (daysLeft <= 3) return { bar: 'bg-rose-400', label: 'text-rose-300 sun:text-rose-700' };
  if (daysLeft <= 7) return { bar: 'bg-amber-400', label: 'text-amber-300 sun:text-amber-800' };
  return { bar: 'bg-[var(--dr-aqua)]', label: 'text-[var(--dr-aqua)]' };
}

/** Thin 4px stock bar; expanded adds detail row. */
export function StockGauge({ remaining, total, daysLeft, expanded = false, className = '' }: StockGaugeProps): React.ReactElement {
  const pct = total > 0 ? Math.min(100, Math.max(0, (remaining / total) * 100)) : 0;
  const tone = toneOf(daysLeft);
  return (
    <div className={`flex flex-col gap-2 ${className}`.trim()}>
      <div
        className="h-1 w-full overflow-hidden rounded-full bg-track"
        role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={remaining} aria-label="المخزون"
      >
        <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${pct}%` }} />
      </div>
      {expanded && (
        <div className="flex items-center justify-between gap-3 dr-phone-meta text-xs">
          <span className={tone.label}>
            متبقي <bdi dir="ltr">{remaining}/{total}</bdi> · يكفي <bdi dir="rtl">{arCount(Math.floor(daysLeft), AR_DAY_AFTER)}</bdi>
          </span>
        </div>
      )}
    </div>
  );
}

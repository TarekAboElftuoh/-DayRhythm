import React from 'react';
import { AR_DAY_AFTER, arCount } from '../../../utils/arCount';

export interface StockGaugeProps {
  remaining: number;
  total: number;
  daysLeft: number;
  /** Warm box: the stock is running out. */
  low: boolean;
  buyLabel?: string;
}

function toneOf(daysLeft: number, low: boolean): { bar: string; label: string } {
  if (daysLeft <= 3) return { bar: 'bg-[var(--dr-danger)]', label: 'text-[var(--dr-danger-ink)]' };
  if (low) return { bar: 'bg-[var(--dr-warning)]', label: 'text-[var(--dr-warning-ink)]' };
  return { bar: 'bg-[var(--dr-aqua)]', label: 'text-[var(--dr-ink-on-wash)]' };
}

/** What is left, how long it lasts and when to buy, in one box. */
export function StockGauge({ remaining, total, daysLeft, low, buyLabel }: StockGaugeProps): React.ReactElement {
  const pct = total > 0 ? Math.min(100, Math.max(0, (remaining / total) * 100)) : 0;
  const tone = toneOf(daysLeft, low);
  return (
    <div className={`rounded-xl border px-3.5 py-3 ${low ? 'border-[var(--dr-warning)]/30 bg-[var(--dr-warning)]/8' : 'border-hairline bg-well'}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <span className="font-medium text-ink">متبقي <bdi dir="ltr" className="font-mono-tabular">{remaining}/{total}</bdi></span>
        <span className={`font-bold ${tone.label}`}>يكفي <bdi dir="rtl">{arCount(Math.floor(daysLeft), AR_DAY_AFTER)}</bdi></span>
      </div>
      <div
        className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-track"
        role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={remaining} aria-label="المخزون"
      >
        <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${pct}%` }} />
      </div>
      {buyLabel && <p className="mt-2 dr-phone-meta text-[13px] text-[var(--dr-ink-soft)]">{buyLabel}</p>}
    </div>
  );
}

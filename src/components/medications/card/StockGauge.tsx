import React from 'react';
import { GlassButton } from '../../ui/GlassButton';

export interface StockGaugeProps {
  remaining: number;
  total: number;
  daysLeft: number;
  expanded?: boolean;
  onBuy?: () => void;
  className?: string;
}

function toneOf(daysLeft: number): { bar: string; label: string } {
  if (daysLeft <= 3) return { bar: 'bg-rose-400', label: 'text-rose-300' };
  if (daysLeft <= 7) return { bar: 'bg-amber-400', label: 'text-amber-300' };
  return { bar: 'bg-[#7FFFD4]', label: 'text-[#7FFFD4]' };
}

/** Thin 4px stock bar; expanded adds detail row + buy trigger. */
export function StockGauge({ remaining, total, daysLeft, expanded = false, onBuy, className = '' }: StockGaugeProps): React.ReactElement {
  const pct = total > 0 ? Math.min(100, Math.max(0, (remaining / total) * 100)) : 0;
  const tone = toneOf(daysLeft);
  return (
    <div className={`flex flex-col gap-2 ${className}`.trim()}>
      <div
        className="h-1 w-full overflow-hidden rounded-full bg-white/10"
        role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={remaining} aria-label="المخزون"
      >
        <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${pct}%` }} />
      </div>
      {expanded && (
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className={tone.label}>
            متبقي <bdi dir="ltr">{remaining}/{total}</bdi> · يكفي <bdi dir="ltr">{Math.floor(daysLeft)}</bdi> يوم
          </span>
          {onBuy && (
            <GlassButton size="sm" variant={daysLeft <= 7 ? 'primary' : 'default'} onClick={onBuy}>
              شراء
            </GlassButton>
          )}
        </div>
      )}
    </div>
  );
}

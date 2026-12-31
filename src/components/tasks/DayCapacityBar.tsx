import React from 'react';
import { computeDayCapacity, type DayCapacityInput } from './dayCapacity';
import { formatDurationAr } from '../../engines/rhythm/constants';

/** Today's planned task time against the free time left before bed. */
export const DayCapacityBar: React.FC<DayCapacityInput> = (input) => {
  const { freeMin, plannedMin, overMin, pct, level } = computeDayCapacity(input);
  const over = level === 'over';
  return (
    <div className="space-y-1">
      <div
        role="progressbar"
        aria-label="سعة اليوم"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, pct)}
        className="h-1 overflow-hidden rounded-full bg-track"
      >
        <div
          className={`h-full rounded-full transition-[width] ${over ? 'bg-amber-400' : 'bg-[var(--dr-aqua)]'}`}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      {over ? (
        <p className="dr-phone-meta text-xs leading-[18px]! text-amber-300 sun:text-amber-700">يتجاوز المخطط الوقت المتاح بمقدار <bdi dir="rtl" className="font-mono-tabular">{formatDurationAr(overMin)}</bdi></p>
      ) : (
        <p className="flex flex-wrap gap-x-3 dr-phone-meta text-xs leading-[18px]! text-[var(--dr-ink-soft)]">
          <span className="whitespace-nowrap">المتاح <bdi dir="rtl" className="font-mono-tabular">{formatDurationAr(freeMin)}</bdi></span>
          <span className="whitespace-nowrap">المخطط <bdi dir="rtl" className="font-mono-tabular">{formatDurationAr(plannedMin)}</bdi></span>
        </p>
      )}
    </div>
  );
};

import React from 'react';
import { computeDayCapacity, type DayCapacityInput } from './dayCapacity';

const clock = (min: number): string => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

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
        className="h-1 overflow-hidden rounded-full bg-zinc-900 [html.theme-sun_&]:bg-zinc-800"
      >
        <div
          className={`h-full rounded-full transition-[width] ${over ? 'bg-amber-400' : 'bg-[var(--dr-aqua)] [html.theme-sun_&]:bg-[var(--accent-primary)]'}`}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      {over ? (
        <p className="text-xs text-amber-300">اليوم مزدحم بـ <bdi dir="ltr" className="font-mono-tabular">{clock(overMin)}</bdi></p>
      ) : (
        <p className="text-xs text-zinc-500">
          فاضي <bdi dir="ltr" className="font-mono-tabular">{clock(freeMin)}</bdi> · مخطط <bdi dir="ltr" className="font-mono-tabular">{clock(plannedMin)}</bdi>
        </p>
      )}
    </div>
  );
};

import React from 'react';
import type { HydrationDayLog } from '../../../types/dayrhythm';

/** Last 7 days as plain bars with each day's goal line. */
export const WeekBars: React.FC<{ history: HydrationDayLog[] }> = ({ history }) => {
  const week = history.slice(-7);
  if (week.length === 0) return null;
  const goalOf = (day: HydrationDayLog) => Math.max(1, day.targetCups);
  // Headroom keeps the goal line inside the bar when the goal is the maximum.
  const scale = Math.max(...week.map((d) => Math.max(d.cupsLogged, goalOf(d)))) * 1.1;
  const average = Math.round((week.reduce((sum, d) => sum + d.cupsLogged, 0) / week.length) * 10) / 10;
  const met = week.filter((d) => d.cupsLogged >= goalOf(d)).length;
  return (
    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <span>آخر <bdi dir="ltr">7</bdi> أيام</span>
        <span className="font-mono-tabular">
          المتوسط <bdi dir="ltr">{average}</bdi> · <bdi dir="ltr">{met}/{week.length}</bdi> أيام
        </span>
      </div>
      <ul className="grid grid-cols-7 gap-1">
        {week.map((day, idx) => {
          const today = idx === week.length - 1;
          const hit = day.cupsLogged >= goalOf(day);
          return (
            <li key={day.dateKey || idx} className="min-w-0 flex flex-col items-center gap-1">
              <span className={`font-mono-tabular text-xs font-bold ${hit ? 'text-[var(--dr-success)]' : 'text-ink'}`}>
                <bdi dir="ltr">{day.cupsLogged}</bdi>
                <span className="sr-only"> من {goalOf(day)} كوب</span>
              </span>
              <span aria-hidden="true" className="relative block h-14 lg:h-[72px] w-full max-w-6 overflow-hidden rounded-md bg-track">
                <span
                  className={`absolute inset-x-0 bottom-0 ${hit ? 'bg-[var(--dr-success)]' : 'bg-[var(--dr-aqua)]'}`}
                  style={{ height: `${(day.cupsLogged / scale) * 100}%` }}
                />
                <span className="absolute inset-x-0 border-t border-dashed border-ink/60" style={{ bottom: `${(goalOf(day) / scale) * 100}%` }} />
              </span>
              <span className={`w-full pb-1 truncate text-center text-[13px] ${today ? 'font-semibold underline underline-offset-4 text-[var(--dr-aqua)]' : 'text-[var(--text-muted)]'}`}>
                {today ? 'اليوم' : day.labelAr.replace(/^ال/, '')}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

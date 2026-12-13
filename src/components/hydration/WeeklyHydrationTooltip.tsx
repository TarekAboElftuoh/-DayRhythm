import React from 'react';
import { Check, Flame } from 'lucide-react';
import { HydrationDayLog, WeatherHydrationInfo } from '../../types/dayrhythm';

export interface HydrationWeeklyChartProps {
  hydrationHistory: HydrationDayLog[];
  weatherInfo?: WeatherHydrationInfo | null;
  cupSizeMl?: number;
}

export interface ChartPoint {
  labelAr: string;
  dateKey: string;
  cups: number;
  target: number;
  ml: number;
  pct: number;
  metTarget: boolean;
  maxTempC: number | null;
  heatExceeded: boolean;
  heatBonusMl: number;
  isToday: boolean;
}

export const WeeklyHydrationTooltip: React.FC<{ pt: ChartPoint | null }> = ({ pt }) => {
  if (!pt) return null;

  return (
    <div
      dir="rtl"
      className="rounded-xl border border-[var(--dr-hairline)] bg-[var(--dr-modal-surface)] text-[var(--text-primary)] px-3 py-2 text-xs shadow-xl [html.theme-sun_&]:shadow-[var(--sun-elev-2)] space-y-1 min-w-[175px]"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-[var(--text-primary)]">
          {pt.labelAr}
          {pt.isToday ? ' (اليوم)' : ''}
        </span>
        {pt.heatExceeded && (
          <span className="text-xs font-semibold text-[var(--status-warning)] flex items-center gap-1">
            <Flame strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            تجاوز حراري
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 font-mono-tabular">
        <span className="text-[var(--text-muted)]">الاستهلاك</span>
        <span className={pt.metTarget ? 'text-[var(--dr-success)] font-semibold' : 'text-[var(--dr-aqua)] font-semibold'}>
          <bdi dir="ltr">{pt.cups} / {pt.target}</bdi> كوب (<bdi dir="ltr">{pt.ml}</bdi> مل)
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 font-mono-tabular">
        <span className="text-[var(--text-muted)]">الالتزام بالهدف</span>
        <span className={`inline-flex items-center gap-1 ${pt.metTarget ? 'text-[var(--dr-success)] font-semibold' : 'text-[var(--text-primary)]'}`}>
          <bdi dir="ltr">{pt.pct}%</bdi>
          {pt.metTarget && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />}
        </span>
      </div>

      {pt.maxTempC !== null && (
        <div className="flex items-center justify-between gap-3 font-mono-tabular pt-1 border-t border-[var(--dr-hairline)]">
          <span className="text-[var(--text-muted)]">العظمى</span>
          <span className={pt.heatExceeded ? 'text-[var(--status-warning)] font-semibold' : 'text-[var(--text-primary)]'}>
            <bdi dir="ltr">{pt.maxTempC}°C</bdi>
            {pt.heatBonusMl > 0 ? <> (<bdi dir="ltr">+{pt.heatBonusMl}</bdi> مل)</> : ' · معتدل'}
          </span>
        </div>
      )}
    </div>
  );
};


import React, { Suspense, lazy } from 'react';
import { BarChart3, ChevronUp } from 'lucide-react';
import type { AppLanguage, HydrationDayLog, WeatherHydrationInfo } from '../../../types/dayrhythm';
import { ChartLoadingFallback } from '../DashboardShared';

const HydrationWeeklyChart = lazy(() => import('../../HydrationWeeklyChart').then((m) => ({ default: m.HydrationWeeklyChart })));

/** Rolling 7-day strip; a tap swaps it for the detailed chart (never both). */
export const HydrationHistory: React.FC<{
  language: AppLanguage;
  hydrationHistory: HydrationDayLog[];
  weatherInfo: WeatherHydrationInfo | null;
  cupSizeMl: number;
  showChart: boolean;
  setShowChart: React.Dispatch<React.SetStateAction<boolean>>;
}> = ({ language, hydrationHistory, weatherInfo, cupSizeMl, showChart, setShowChart }) => {
  if (hydrationHistory.length === 0) return null;
  const week = hydrationHistory.slice(-7);
  const cups = week.reduce((total, day) => total + day.cupsLogged, 0);
  const goals = week.filter((day) => day.cupsLogged >= Math.max(1, day.targetCups)).length;
  return (
    <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
      <button
        type="button"
        aria-expanded={showChart}
        onClick={() => setShowChart((v) => !v)}
        className="dr-press w-full min-h-[44px] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] hover:text-[var(--dr-aqua)] cursor-pointer"
      >
        <span className="flex items-center gap-1">
          {showChart ? <ChevronUp strokeWidth={1.75} className="w-4 h-4" /> : <BarChart3 strokeWidth={1.75} className="w-4 h-4" />}
          <span>{showChart ? 'إخفاء التفاصيل' : 'السجل الأسبوعي'}</span>
        </span>
        <span className="font-mono-tabular text-[var(--dr-aqua)]">
          <bdi dir="ltr">{cups}</bdi> كوب · أيام تحقق الهدف <bdi dir="ltr">{goals}/{week.length}</bdi>
        </span>
      </button>

      {showChart ? (
        <Suspense fallback={<ChartLoadingFallback />}>
          <HydrationWeeklyChart hydrationHistory={hydrationHistory} weatherInfo={weatherInfo} cupSizeMl={cupSizeMl} />
        </Suspense>
      ) : (
        <button
          type="button"
          aria-label="عرض تفاصيل آخر 7 أيام"
          onClick={() => setShowChart(true)}
          className="dr-press dr-press--card block w-full cursor-pointer"
        >
          <span className="grid grid-cols-7 gap-1 min-w-0">
            {week.map((day, idx, arr) => {
              const isTodayCell = idx === arr.length - 1;
              const ratio = Math.min(1, day.cupsLogged / Math.max(1, day.targetCups));
              const hitGoal = day.cupsLogged >= Math.max(1, day.targetCups);
              return (
                <span
                  key={day.dateKey || `${day.labelAr}-${idx}`}
                  title={`${day.labelAr}: ${day.cupsLogged} من ${day.targetCups} كوب`}
                  className={`block min-w-0 rounded-xl border px-0.5 sm:px-1 py-1 text-center transition-colors ${
                    hitGoal
                      ? 'border-[var(--dr-success)]/35 bg-[var(--dr-success)]/10'
                      : isTodayCell
                        ? 'border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/[0.07]'
                        : 'border-[var(--border-subtle)] bg-track/20 sun:bg-veil/2'
                  }`}
                >
                  <span
                    className={`block text-[11px] sm:text-xs truncate ${
                      isTodayCell ? 'text-[var(--dr-aqua)] font-bold' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {isTodayCell ? 'اليوم' : day.labelAr}
                  </span>
                  <span className="block h-1.5 w-full rounded-full bg-track/80 sun:bg-track overflow-hidden my-0.5">
                    <span
                      className={`block h-full w-full rounded-full transition-transform duration-300 ${
                        language === 'ar' ? 'origin-right' : 'origin-left'
                      } ${hitGoal ? 'bg-[var(--dr-success)]' : 'bg-[var(--dr-aqua)]'}`}
                      style={{ transform: `scaleX(${ratio})` }}
                    />
                  </span>
                  <span
                    className={`block font-mono-tabular text-xs font-bold ${
                      hitGoal
                        ? 'text-[var(--dr-success)]'
                        : day.cupsLogged > 0
                          ? 'text-ink'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {day.cupsLogged}
                  </span>
                </span>
              );
            })}
          </span>
        </button>
      )}
    </div>
  );
};

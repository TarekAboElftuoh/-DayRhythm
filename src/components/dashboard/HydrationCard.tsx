import React, { useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, DailyRhythmPlan, HydrationDayLog, WeatherHydrationInfo } from '../../types/dayrhythm';
import { Celebrate } from '../ui/Celebrate';
import { HydrationHeader } from './hydration/HydrationHeader';
import { HydrationCupGrid } from './hydration/HydrationCupGrid';
import type { CupRules, NextCup } from './hydration/cupState';
import { WeekBars } from './hydration/WeekBars';
import { TimeText } from '../ui/TimeText';
import { useTr } from '../../engines/i18nLive';

type HydrationSlotItem = DailyRhythmPlan['hydrationSlots'][number];

export interface HydrationCardProps extends CupRules {
  language: AppLanguage;
  hydrationToday: HydrationDayLog;
  hydrationHistory: HydrationDayLog[];
  onToggleWaterSlot: (index: number) => void;
  isFastingToday: boolean;
  weatherInfo: WeatherHydrationInfo | null;
  /** Millilitres the day's free time could not hold (plan.hydrationCapDeficitCups x cup size). */
  capDeficitMl?: number;
  cardSurface: string;
  scheduledHydrationSlots: HydrationSlotItem[];
  scheduledTargetCups: number;
  displayedCupsLogged: number;
  totalMl: number;
  targetMl: number;
  waterPct: number;
  nextCup: NextCup;
}

export const HydrationCard = React.memo(function HydrationCard(props: HydrationCardProps) {
  const tr = useTr();
  const {
    language, hydrationToday, hydrationHistory, onToggleWaterSlot, isFastingToday,
    weatherInfo, capDeficitMl = 0, cardSurface, scheduledHydrationSlots,
    scheduledTargetCups, displayedCupsLogged, totalMl, targetMl, waterPct, nextCup,
    nowMinutes, lowEnergyActive, waterPaused,
  } = props;
  // Burst only when this view sees the goal reached from below (not when cloud sync lands at 100%).
  const hasCups = scheduledHydrationSlots.length > 0 || hydrationToday.slots.some(Boolean);
  // Keep the last shortfall text while the line collapses (React's adjust-state-in-render pattern).
  const [shownDeficitMl, setShownDeficitMl] = useState(capDeficitMl);
  if (capDeficitMl > 0 && capDeficitMl !== shownDeficitMl) setShownDeficitMl(capDeficitMl);
  const prevWaterPctRef = useRef(waterPct);
  const [celebrateWater, setCelebrateWater] = useState(false);
  useEffect(() => {
    const prev = prevWaterPctRef.current;
    prevWaterPctRef.current = waterPct;
    setCelebrateWater(prev > 0 && prev < 100 && waterPct >= 100);
  }, [waterPct]);
  const next = nextCup.kind === 'next' ? nextCup.slot : null;
  const isWakeNext = next?.kind === 'wake_electrolyte';
  return (
    <ErrorBoundary sectionTitle={tr('الماء والترطيب', 'Water & hydration')} compact>
      <section className={`relative rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
        <Celebrate active={celebrateWater} />
        <HydrationHeader
          language={language}
          isFastingToday={isFastingToday}
          cupsLogged={displayedCupsLogged}
          targetCups={scheduledTargetCups}
          totalMl={totalMl}
          targetMl={targetMl}
        />

        {hasCups && (
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0 text-sm font-mono-tabular text-[var(--dr-ink-soft)]">
            <div className="min-w-0">
              {next ? (
                <>
                  <div className="truncate">
                    {tr('التالي:', 'Next:')}{' '}
                    {isWakeNext ? (
                      <span>{next.silent ? tr('كوب الإفطار', 'Iftar cup') : tr('كوب الاستيقاظ', 'Wake-up cup')} · {tr('أملاح', 'electrolytes')}</span>
                    ) : (
                      <span>{tr('كوب', 'Cup')} <bdi dir="ltr">{next.cupIndex}</bdi></span>
                    )}{' '}
                    · <strong className="text-[15px] text-[var(--dr-aqua)]"><TimeText value={formatMinutes12h(next.timeMinutes, language)} /></strong>
                  </div>
                  {isWakeNext && next.noteAr && language === 'ar' ? <div className="truncate text-[11px] text-[var(--text-muted)] mt-1">{next.noteAr}</div> : null}
                </>
              ) : nextCup.kind === 'remaining' ? (
                <span className="text-[var(--text-muted)]">{tr('أكواب غير مسجلة', 'Cups not logged')} <bdi dir="ltr">{nextCup.count}</bdi></span>
              ) : (
                <span className="font-semibold text-[var(--dr-ink-on-wash)]">{tr('حققت هدف اليوم', 'Daily goal reached')}</span>
              )}
            </div>
            {(waterPaused || displayedCupsLogged > scheduledTargetCups) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {waterPaused && (
                  <span className="text-[13px] text-[var(--text-muted)]">
                    {tr('مؤجل · سفر', 'Paused · travel')}
                  </span>
                )}
                {displayedCupsLogged > scheduledTargetCups && (
                  <span className="text-[13px] font-semibold text-[var(--dr-ink-on-wash)]">
                    <bdi dir="ltr">+{displayedCupsLogged - scheduledTargetCups}</bdi> {tr('فوق الهدف', 'over goal')}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {weatherInfo && weatherInfo.heatBonusMl > 0 && (
          <div className="text-[13px] font-mono-tabular text-[var(--text-muted)]">
            <bdi dir="ltr">+{weatherInfo.heatBonusMl}</bdi> {tr('مل إضافية بسبب الحرارة', 'ml extra for the heat')} (<bdi dir="ltr">{weatherInfo.maxTempC}°C</bdi>)
          </div>
        )}

        <div>
          {/* Named grid-row reveal (glass-forms.css), reduced-motion safe; inside this block so space-y adds no gap. */}
          <div className="glass-accordion__body" data-open={capDeficitMl > 0} inert={capDeficitMl <= 0}>
            <div className="min-h-0 overflow-hidden">
              <p className="pb-3 text-[13px] font-mono-tabular text-[var(--text-muted)]">
                {isFastingToday && targetMl < 1400
                  ? tr('نافذة الإفطار قصيرة الليلة · الحد الآمن للساعة لا يسع 1400 مل', 'Short eating window tonight · safe hourly pacing cannot fit 1400 ml')
                  : <>{isFastingToday ? tr('وقت الإفطار قصير الليلة', 'Short eating window tonight') : tr('وقت اليوم قصير', 'Short day')} · <bdi dir="ltr">-{shownDeficitMl}</bdi> {tr('مل عن الهدف الكامل', 'ml from the full goal')}</>}
              </p>
            </div>
          </div>
          <HydrationCupGrid
            language={language}
            slots={hydrationToday.slots}
            scheduledSlots={scheduledHydrationSlots}
            onToggleWaterSlot={onToggleWaterSlot}
            nextIndex={next ? next.cupIndex - 1 : undefined}
            nowMinutes={nowMinutes}
            lowEnergyActive={lowEnergyActive}
            waterPaused={waterPaused}
          />
        </div>

        <WeekBars
          history={hydrationHistory}
          cupSizeMl={scheduledTargetCups > 0 && targetMl > 0 ? Math.round(targetMl / scheduledTargetCups) : 250}
        />
      </section>
    </ErrorBoundary>
  );
});

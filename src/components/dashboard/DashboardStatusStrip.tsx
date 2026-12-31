import React, { useMemo } from 'react';
import { Thermometer } from 'lucide-react';
import type { DashboardController } from './useDashboardController';
import { ChargingStatusCard, shouldShowChargingCard } from './ChargingStatusCard';
import { NoticeBanner } from '../ui/NoticeBanner';
import { ScreenShieldPill } from './ScreenShieldPill';
import { useTr } from '../../engines/i18nLive';
import { nightsAround } from '../../engines/rhythm/sleepHabitWindow';

export { ChargingStatusCard, shouldShowChargingCard };

/** Today-tab status: standalone thermal alert when not charging. */
export const DashboardStatusStrip: React.FC<{ d: DashboardController }> = ({ d }) => {
  const tr = useTr();
  const {
    phoneBattery, phoneChargeLimitPct,
    dailyRhythmPlan, activeTimeZone,
  } = d;
  const isChargingVisible = shouldShowChargingCard(phoneBattery, phoneChargeLimitPct);
  const nights = useMemo(() => nightsAround(dailyRhythmPlan), [dailyRhythmPlan]);
  const temperatureC = phoneBattery?.temperatureC;
  const thermalGuard =
    Boolean(phoneBattery?.thermalGuard) || (typeof temperatureC === 'number' && temperatureC > 41);

  return (
    <>
      <ScreenShieldPill
        bedtimeMin={dailyRhythmPlan.bedtimeMin}
        wakeMin={dailyRhythmPlan.wakeMin}
        timeZone={activeTimeZone}
        nights={nights}
      />

      <NoticeBanner tone="info" show={!isChargingVisible && thermalGuard} className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Thermometer strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
            <span>{tr('تنبيه حرارة البطارية', 'Battery temperature alert')}</span>
          </div>
          <span dir="ltr" className="font-mono-tabular text-[var(--dr-aqua)]">
            {typeof temperatureC === 'number' ? `${Math.round(temperatureC)}°C` : '> 41°C'}
          </span>
      </NoticeBanner>
    </>
  );
};

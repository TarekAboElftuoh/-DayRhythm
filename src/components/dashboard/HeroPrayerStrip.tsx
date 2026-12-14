import React from 'react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, PrayerTimeItem } from '../../types/dayrhythm';

export interface HeroPrayerStripProps {
  language: AppLanguage;
  prayers: PrayerTimeItem[];
  showLivePrayer: boolean;
  nowMinutes: number;
  nextObligatoryPrayerId: string | null;
  locationResolutionState?: 'idle' | 'resolving_gps' | 'gps_locked' | 'timezone_fallback';
}

/** The five obligatory prayers with the next prayer highlighted. */
export function HeroPrayerStrip({
  language, prayers, showLivePrayer, nowMinutes, nextObligatoryPrayerId, locationResolutionState,
}: HeroPrayerStripProps) {
  const ar = language === 'ar';
  const obligatory = prayers.filter((p) => p.isObligatory);
  const showAlerts = showLivePrayer && obligatory.some((p) => p.alarmMinutes !== p.adhanMinutes);
  const adhanLabel = ar ? 'الأذان' : 'Adhan';
  const alertLabel = ar ? 'التنبيه' : 'Alert';

  return (
    <div className="min-w-0">
      <div
        className={`grid grid-cols-[auto_repeat(5,minmax(0,1fr))] gap-x-1 sm:gap-x-2 text-center text-[11px] min-[384px]:text-xs sm:text-sm leading-5 ${
          showAlerts ? 'grid-rows-[auto_auto_auto]' : 'grid-rows-[auto_auto]'
        }`}
      >
        <div aria-hidden="true" className="row-span-full grid grid-rows-subgrid text-start text-[var(--text-muted)] py-1 border-y border-transparent">
          <span className="row-start-2">{adhanLabel}</span>
          {showAlerts && <span className="row-start-3">{alertLabel}</span>}
        </div>
        {obligatory.map((p) => {
          const next = showLivePrayer && p.id === nextObligatoryPrayerId;
          const muted = !showLivePrayer || (p.adhanMinutes < nowMinutes && !next);
          return (
            <div
              key={p.id}
              aria-current={next ? 'true' : undefined}
              className={`row-span-full grid grid-rows-subgrid min-w-0 rounded-lg border py-1 ${
                next ? 'border-[var(--dr-aqua)] font-semibold text-[var(--dr-aqua)]'
                  : `border-transparent ${muted ? 'text-[var(--text-muted)]' : 'text-ink'}`
              }`}
            >
              <span className="sm:text-base [overflow-wrap:anywhere]">
                {next && <span className="sr-only">{ar ? 'الصلاة القادمة ' : 'Next prayer '}</span>}
                {ar ? p.nameAr : <bdi dir="ltr">{p.nameEn}</bdi>}
              </span>
              <span className="font-mono-tabular">
                <span className="sr-only">{adhanLabel} </span>
                <bdi dir="ltr">{showLivePrayer ? formatMinutes12h(p.adhanMinutes, language) : '--:--'}</bdi>
              </span>
              {showAlerts && p.alarmMinutes !== p.adhanMinutes && (
                <span className="font-mono-tabular text-[11px] sm:text-xs font-normal text-[var(--text-muted)]">
                  <span className="sr-only">{alertLabel} </span>
                  <bdi dir="ltr">{formatMinutes12h(p.alarmMinutes, language)}</bdi>
                </span>
              )}
            </div>
          );
        })}
      </div>

      {!showLivePrayer && (
        <p className="mt-2 text-[13px] text-[var(--text-muted)] text-center">
          {locationResolutionState === 'resolving_gps'
            ? ar ? 'جارٍ تحديد الموقع لحساب المواقيت' : 'Finding your location for prayer times'
            : ar ? 'بانتظار تحديد الموقع' : 'Waiting for your location'}
        </p>
      )}
    </div>
  );
}

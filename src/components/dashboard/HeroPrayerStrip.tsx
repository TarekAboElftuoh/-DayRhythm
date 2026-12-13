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
  return (
    <div className="border-t border-[var(--border-subtle)] pt-4 min-w-0">
      <div className="grid grid-cols-5 gap-1 sm:gap-2 text-center">
        {prayers
          .filter((p) => p.isObligatory)
          .map((p) => {
            const isNextPrayer = showLivePrayer && p.id === nextObligatoryPrayerId;
            const isPassed = showLivePrayer && p.adhanMinutes < nowMinutes && !isNextPrayer;
            return (
              <div
                key={p.id}
                aria-current={isNextPrayer ? 'true' : undefined}
                className={`rounded-xl py-2 px-1 sm:px-2 min-w-0 glass-card ${isNextPrayer ? 'glass-pill-active' : ''}`}
              >
                <div
                  className={`text-[13px] truncate ${
                    isNextPrayer ? 'font-semibold text-[var(--text-primary)]' : isPassed ? 'font-medium text-[var(--text-muted)]' : 'font-medium text-[var(--text-primary)]'
                  }`}
                >
                  {language === 'ar' ? p.nameAr : p.nameEn}
                </div>
                <div
                  className={`font-mono-tabular text-xs sm:text-sm font-semibold mt-1 whitespace-nowrap ${
                    showLivePrayer
                      ? isNextPrayer
                        ? 'text-[var(--dr-aqua)]'
                        : isPassed ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <bdi dir="ltr">{showLivePrayer ? formatMinutes12h(p.alarmMinutes, language) : '--:--'}</bdi>
                </div>
                {showLivePrayer && p.alarmMinutes !== p.adhanMinutes && (
                  <div className="font-mono-tabular text-[11px] text-[var(--text-muted)] mt-1 whitespace-nowrap">
                    <bdi dir="ltr">{formatMinutes12h(p.adhanMinutes, language)}</bdi>
                  </div>
                )}
              </div>
            );
          })}
      </div>

      {!showLivePrayer && (
        <div className="mt-2 text-[13px] text-[var(--text-muted)] text-center">
          {locationResolutionState === 'resolving_gps'
            ? 'جارٍ تحديد الموقع لحساب المواقيت'
            : 'بانتظار تحديد الموقع'}
        </div>
      )}
    </div>
  );
}

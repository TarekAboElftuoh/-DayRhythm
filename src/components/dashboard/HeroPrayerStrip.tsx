import React from 'react';
import { FluentEmoji } from '../FluentEmoji';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, PrayerTimeItem } from '../../types/dayrhythm';
import { TimeText } from '../ui/TimeText';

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
    <div className="min-w-0">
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
                className={`relative min-w-0 rounded-xl border px-1 py-2 sm:px-2 ${
                  isNextPrayer
                    ? 'dr-chosen'
                    : 'border-transparent'
                }`}
              >
                <FluentEmoji
                  emoji={p.emojiPair.split(' ')[1] ?? p.emojiPair}
                  size={22}
                  className={`mx-auto block size-[18px] sm:size-[22px] ${isPassed ? 'opacity-60 saturate-[.7]' : ''}`}
                />
                <div
                  className={`mt-1 truncate text-sm leading-[22px] sm:text-[15px] ${
                    isNextPrayer ? 'font-bold text-ink' : isPassed ? 'font-medium text-[var(--text-muted)]' : 'font-semibold text-ink'
                  }`}
                >
                  {language === 'ar' ? p.nameAr : p.nameEn}
                </div>
                <div
                  data-prayer-time=""
                  className={`whitespace-nowrap font-mono-tabular text-[12px] leading-5 sm:text-[13px] ${isNextPrayer ? 'font-bold' : 'font-medium'} ${
                    showLivePrayer
                      ? isNextPrayer
                        ? 'text-[var(--dr-aqua)]'
                        : isPassed ? 'text-[var(--text-muted)]' : 'text-[var(--dr-ink-soft)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <TimeText value={showLivePrayer ? formatMinutes12h(p.adhanMinutes, language) : '--:--'} />
                </div>
                {showLivePrayer && p.alarmMinutes !== p.adhanMinutes && (
                  <div className="mt-1 dr-phone-micro text-[11px] leading-tight text-[var(--text-muted)]">
                    <div className="truncate">{language === 'ar' ? 'تنبيه' : 'Alert'}</div>
                    <div className="whitespace-nowrap font-mono-tabular">
                      <TimeText value={formatMinutes12h(p.alarmMinutes, language)} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
      </div>

      {!showLivePrayer && (
        <div className="mt-2 dr-phone-meta text-[13px] text-[var(--text-muted)] text-center">
          {locationResolutionState === 'resolving_gps'
            ? language === 'ar' ? 'جارٍ تحديد الموقع لحساب المواقيت' : 'Finding your location for prayer times'
            : language === 'ar' ? 'بانتظار تحديد الموقع' : 'Waiting for location'}
        </div>
      )}
    </div>
  );
}

import React from 'react';
import { Check } from 'lucide-react';
import { FluentEmoji } from '../FluentEmoji';
import { formatDurationAr } from '../../engines/rhythm/constants';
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
            const untilMin = isNextPrayer ? (p.adhanMinutes - Math.floor(nowMinutes) + 1440) % 1440 : 0;
            return (
              <div
                key={p.id}
                aria-current={isNextPrayer ? 'true' : undefined}
                className={`relative min-w-0 rounded-xl border px-1 py-2 sm:px-2 ${
                  isNextPrayer
                    ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15'
                    : isPassed ? 'border-hairline/50' : 'glass-card'
                }`}
              >
                {isPassed && <Check aria-label="انتهت" strokeWidth={2} className="absolute end-1 top-1 size-3 text-[var(--text-muted)]" />}
                <FluentEmoji
                  emoji={p.emojiPair.split(' ')[1] ?? p.emojiPair}
                  size={22}
                  className={`mx-auto block size-[18px] sm:size-[22px] ${isPassed ? 'opacity-55' : ''}`}
                />
                <div
                  className={`mt-1 truncate text-[13px] ${
                    isNextPrayer ? 'font-bold text-ink' : isPassed ? 'font-medium text-[var(--text-muted)]' : 'font-medium text-ink'
                  }`}
                >
                  {language === 'ar' ? p.nameAr : p.nameEn}
                </div>
                <div
                  className={`mt-1 whitespace-nowrap font-mono-tabular text-xs sm:text-sm font-semibold ${
                    showLivePrayer
                      ? isNextPrayer
                        ? 'text-[var(--dr-aqua)]'
                        : isPassed ? 'text-[var(--text-muted)]' : 'text-ink'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <bdi>{showLivePrayer ? formatMinutes12h(p.alarmMinutes, language) : '--:--'}</bdi>
                </div>
                {showLivePrayer && p.alarmMinutes !== p.adhanMinutes && (
                  <div className="mt-1 whitespace-nowrap font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    <bdi>{formatMinutes12h(p.adhanMinutes, language)}</bdi>
                  </div>
                )}
                {isNextPrayer && (
                  <>
                    <div className="mt-1 text-[11px] font-semibold text-[var(--dr-aqua)] sm:hidden">القادمة</div>
                    <div className="mt-1 hidden truncate text-[11px] font-semibold text-[var(--dr-aqua)] sm:block">
                      بعد {formatDurationAr(untilMin)}
                    </div>
                  </>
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

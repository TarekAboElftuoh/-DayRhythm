import React, { useCallback } from 'react';
import { CalendarCheck, CalendarClock } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import type { AppLanguage, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { trueNowMs } from '../../engines/trueClock';
import { useVisibleTick } from '../../hooks/useVisibleTick';
import { formatSecClock } from './DashboardShared';

const nextMinuteDelay = () => 60_000 - (trueNowMs() % 60_000) + 40;

/** Minute-granularity timezone clock used by timeline projections (no 15s/second re-renders). */
export function useMinuteClock(activeTimeZone: string): number {
  const readMinute = useCallback(
    () => getNowMinutesInTimeZone(activeTimeZone, new Date(trueNowMs())),
    [activeTimeZone],
  );
  return useVisibleTick(readMinute, nextMinuteDelay);
}

function getNowSecInTimeZone(timeZone: string): number {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      numberingSystem: 'latn',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hhRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const hh = hhRaw === 24 ? 0 : hhRaw;
    const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const ss = Number(parts.find((p) => p.type === 'second')?.value ?? '0');
    if (Number.isFinite(hh) && Number.isFinite(mm) && Number.isFinite(ss)) {
      return hh * 3600 + mm * 60 + ss;
    }
  } catch {
    // fall back to local clock
  }
  return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
}

export interface HeroCountdownClockProps {
  activeTimeZone: string;
  language: AppLanguage;
  calendarConnected: boolean;
  nextAlarmBlock: ScheduleBlock | null;
  isNextBlockHappeningNow: boolean;
  guestNextPrayer: { prayer: PrayerTimeItem; targetSec: number } | null;
}

/**
 * Isolated leaf clock for the Focal Hero Card. Owns the 1s tick and Intl.DateTimeFormat
 * lookup so dashboard hooks and parent cards never re-render on clock ticks.
 */
export const HeroCountdownClock = React.memo(function HeroCountdownClock({
  activeTimeZone,
  language,
  calendarConnected,
  nextAlarmBlock,
  isNextBlockHappeningNow,
  guestNextPrayer,
}: HeroCountdownClockProps) {
  const readSecond = useCallback(() => getNowSecInTimeZone(activeTimeZone), [activeTimeZone]);
  const hasCountdown = Boolean(calendarConnected ? nextAlarmBlock : guestNextPrayer);
  const nowSecOfDay = useVisibleTick(readSecond, 1000, { enabled: hasCountdown });

  if (!hasCountdown) {
    return (
      <EmptyState
        icon={calendarConnected ? CalendarCheck : CalendarClock}
        title={calendarConnected
          ? language === 'ar' ? 'لا أحداث متبقية اليوم' : 'No more events today'
          : language === 'ar' ? 'سجّل الدخول لعرض جدولك' : 'Sign in to view your schedule'}
      />
    );
  }

  let clock = '';
  let caption = '';

  if (!calendarConnected) {
    if (guestNextPrayer) {
      const rem = Math.max(0, guestNextPrayer.targetSec - nowSecOfDay);
      clock = formatSecClock(rem);
      caption = language === 'ar'
        ? `حتى أذان ${guestNextPrayer.prayer.nameAr}`
        : `Until ${guestNextPrayer.prayer.nameEn} adhan`;
    }
  } else if (nextAlarmBlock) {
    if (isNextBlockHappeningNow) {
      const endSec = (nextAlarmBlock.startMin + Math.max(1, nextAlarmBlock.durationMin)) * 60;
      const remSec = Math.max(1, endSec - nowSecOfDay);
      clock = formatSecClock(remSec);
      caption = language === 'ar' ? 'حتى نهاية الحدث' : 'Until the event ends';
    } else {
      const startSec = nextAlarmBlock.startMin * 60;
      const diffSec = Math.max(0, startSec - nowSecOfDay);
      clock = formatSecClock(diffSec);
      caption = language === 'ar' ? 'حتى بداية الحدث' : 'Until the event starts';
    }
  }

  return (
    <div className="min-w-0 text-end sm:text-start shrink-0 flex flex-row sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 pt-2 sm:pt-0 border-t border-[var(--border-subtle)] sm:border-t-0">
      <bdi
        dir="ltr"
        data-countdown=""
        className="font-digits text-4xl sm:text-5xl font-semibold leading-none whitespace-nowrap text-[var(--dr-aqua)]"
      >
        {clock}
      </bdi>
      <div className="text-[13px] font-medium text-[var(--text-muted)]">
        {caption}
      </div>
    </div>
  );
});

import React, { useEffect, useState } from 'react';
import type { AppLanguage, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { trueNowMs } from '../../engines/trueClock';
import { formatSecClock } from './DashboardShared';

/** Minute-granularity timezone clock used by timeline projections (no 15s/second re-renders). */
export function useMinuteClock(activeTimeZone: string): number {
  const [nowMinutes, setNowMinutes] = useState<number>(() => getNowMinutesInTimeZone(activeTimeZone, new Date(trueNowMs())));
  useEffect(() => {
    const syncMinute = () => {
      const next = getNowMinutesInTimeZone(activeTimeZone, new Date(trueNowMs()));
      setNowMinutes((prev) => (prev === next ? prev : next));
    };
    syncMinute();
    let timerId: number | null = null;
    const scheduleNext = () => {
      const msToNextMin = 60_000 - (trueNowMs() % 60_000) + 40;
      timerId = window.setTimeout(() => {
        syncMinute();
        scheduleNext();
      }, msToNextMin);
    };
    const stopTicker = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stopTicker();
      else { syncMinute(); scheduleNext(); }
    };
    const onFocus = () => {
      syncMinute();
      if (document.visibilityState !== 'hidden' && timerId === null) scheduleNext();
    };
    if (document.visibilityState !== 'hidden') scheduleNext();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopTicker();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeTimeZone]);
  return nowMinutes;
}

function getNowSecInTimeZone(timeZone: string): number {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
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
  const [nowSecOfDay, setNowSecOfDay] = useState<number>(() => getNowSecInTimeZone(activeTimeZone));

  useEffect(() => {
    const sync = () => setNowSecOfDay(getNowSecInTimeZone(activeTimeZone));
    sync();
    let intervalId: number | null = null;
    const start = () => {
      if (intervalId === null) intervalId = window.setInterval(sync, 1000);
    };
    const stop = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };
    const onVisOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') stop();
      else {
        sync();
        start();
      }
    };
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') start();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisOrFocus);
    window.addEventListener('focus', onVisOrFocus);
    return () => {
      stop();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisOrFocus);
      window.removeEventListener('focus', onVisOrFocus);
    };
  }, [activeTimeZone]);

  let clock = '✓';
  let caption = language === 'ar' ? 'انتهى اليوم' : 'All done';

  if (!calendarConnected) {
    if (guestNextPrayer) {
      const rem = Math.max(0, guestNextPrayer.targetSec - nowSecOfDay);
      clock = formatSecClock(rem);
      caption = language === 'ar'
        ? `حتى أذان ${guestNextPrayer.prayer.nameAr}`
        : `Until ${guestNextPrayer.prayer.nameEn} adhan`;
    } else {
      clock = '00:00';
      caption = language === 'ar' ? 'سجّل الدخول لعرض جدولك' : 'Sign in to sync schedule';
    }
  } else if (nextAlarmBlock) {
    if (isNextBlockHappeningNow) {
      const endSec = (nextAlarmBlock.startMin + Math.max(1, nextAlarmBlock.durationMin)) * 60;
      const remSec = Math.max(1, endSec - nowSecOfDay);
      const remMin = Math.ceil(remSec / 60);
      const h = Math.floor(remMin / 60);
      const m = remMin % 60;
      clock = formatSecClock(remSec);
      caption = language === 'ar'
        ? (h > 0 ? `متبقي الآن (${h} س ${m} د)` : `متبقي الآن (${m} د)`)
        : h > 0 ? `Left now (${h}h ${m}m)` : `Left now (${m}m)`;
    } else {
      const startSec = nextAlarmBlock.startMin * 60;
      const diffSec = Math.max(0, startSec - nowSecOfDay);
      const diffMin = Math.ceil(diffSec / 60);
      const h = Math.floor(diffMin / 60);
      const m = diffMin % 60;
      clock = formatSecClock(diffSec);
      caption = language === 'ar'
        ? (h > 0 ? `يبدأ بعد ${h} س و ${m} د` : `يبدأ بعد ${m} د`)
        : h > 0 ? `Starts in ${h}h ${m}m` : `Starts in ${m}m`;
    }
  }

  return (
    <div className="text-end sm:text-start shrink-0 flex flex-row sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 pt-2 sm:pt-0 border-t border-[var(--border-subtle)] sm:border-t-0">
      <div
        data-countdown=""
        className="font-digits text-4xl sm:text-5xl font-semibold tracking-tight leading-none whitespace-nowrap text-[var(--dr-aqua)]"
      >
        {clock}
      </div>
      <div className="text-xs font-medium text-zinc-400 whitespace-nowrap">
        {caption}
      </div>
    </div>
  );
});

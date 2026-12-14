import React from 'react';
import { Pressable } from '../ui/Pressable';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/rhythm/constants';
import type { AppLanguage, PomodoroState, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { HeroCountdownClock } from './HeroCountdownClock';
import { HeroPrayerStrip } from './HeroPrayerStrip';
import { PomodoroHeroButton } from './PomodoroHeroButton';

export interface FocalHeroCardProps {
  language: AppLanguage;
  prayers: PrayerTimeItem[];
  pomodoro: PomodoroState;
  onOpenPomodoro: () => void;
  calendarConnected: boolean;
  prayersReady?: boolean;
  locationResolutionState?: 'idle' | 'resolving_gps' | 'gps_locked' | 'timezone_fallback';
  activeTimeZone: string;
  setConfirmHeroCompleteId: (id: string | null) => void;
  nowMinutes: number;
  nextAlarmBlock: ScheduleBlock | null;
  /** Small second line of "القادم": countdown to what else is coming. */
  upNextSecond: { title: string; inMin: number } | null;
  nextObligatoryPrayerId: string | null;
  isNextBlockHappeningNow: boolean;
  nextAlarmDisplay: { title: string; detail: string };
  guestNextPrayer: { prayer: PrayerTimeItem; targetSec: number } | null;
  heroProgressPct: number;
}

function activityTitle(title: string, prayers: PrayerTimeItem[], language: AppLanguage) {
  const match = title.match(/^أذان\s*-\s*\d+\s*د(?:\s*·\s*(.+))?$/);
  if (!match) return title;
  const prayer = prayers.find((p) => p.nameAr === match[1]);
  const isAlert = !prayer || prayer.alarmMinutes !== prayer.adhanMinutes;
  if (language === 'en') return [prayer?.nameEn ?? match[1], isAlert ? 'Adhan alert' : 'Adhan'].join(' ').trim();
  return [isAlert ? 'تنبيه أذان' : 'أذان', match[1]].join(' ').trim();
}

export const FocalHeroCard = React.memo(function FocalHeroCard({
  language, prayers, pomodoro, onOpenPomodoro, calendarConnected, prayersReady, locationResolutionState,
  activeTimeZone, setConfirmHeroCompleteId, nowMinutes, nextAlarmBlock, upNextSecond, nextObligatoryPrayerId,
  isNextBlockHappeningNow, nextAlarmDisplay, guestNextPrayer, heroProgressPct,
}: FocalHeroCardProps) {
  const ar = language === 'ar';
  const isMobile = useIsMobileViewport();
  const hasFocus = Boolean(nextAlarmBlock || guestNextPrayer);
  const title = nextAlarmBlock
    ? activityTitle(nextAlarmDisplay.title, prayers, language)
    : guestNextPrayer
      ? ar ? `أذان ${guestNextPrayer.prayer.nameAr}` : `${guestNextPrayer.prayer.nameEn} adhan`
      : ar ? 'اليوم' : 'Today';
  const time = (minutes: number) => <bdi dir="ltr">{formatMinutes12h(minutes, language)}</bdi>;
  const now = ar ? 'الآن' : 'Now';
  const upcoming = ar ? 'القادم' : 'Up next';
  const secondary = upNextSecond ? (
    <p className="flex min-w-0 items-baseline gap-1 text-[13px] text-[var(--text-muted)]">
      <span className="truncate">{ar ? 'يليه' : 'Then'} <bdi>{activityTitle(upNextSecond.title, prayers, language)}</bdi></span>
      <span className="shrink-0">
        · {upNextSecond.inMin <= 0 ? now : ar
          ? <>بعد <bdi>{formatDurationAr(upNextSecond.inMin)}</bdi></>
          : <bdi dir="ltr">in {upNextSecond.inMin} min</bdi>}
      </span>
    </p>
  ) : nextAlarmDisplay.detail && (
    <bdi className="block truncate text-[13px] text-[var(--text-muted)]">{nextAlarmDisplay.detail}</bdi>
  );
  const complete = nextAlarmBlock && !nextAlarmBlock.isAnchor && (
    <Pressable
      type="button"
      onClick={() => setConfirmHeroCompleteId(nextAlarmBlock.id)}
      className="glass-btn glass-btn--primary min-h-11 shrink-0 px-3 rounded-xl text-[13px] md:text-sm font-semibold cursor-pointer whitespace-nowrap"
    >
      {ar ? 'إنجاز المهمة' : 'Mark done'}
    </Pressable>
  );

  return (
    <ErrorBoundary sectionTitle="المتابعة اللحظية" compact>
      <section dir={ar ? 'rtl' : 'ltr'} className="glass-card rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="grid min-w-0 gap-2 sm:gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center md:grid-cols-[minmax(0,1fr)_auto_auto]">
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0 flex-1">
              {hasFocus && (
                <div className="flex flex-wrap items-baseline gap-x-2 text-[13px] font-mono-tabular text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--dr-aqua)]">{isNextBlockHappeningNow ? now : upcoming}</span>
                  {nextAlarmBlock
                    ? nextAlarmBlock.isAllDay
                      ? ar ? 'طوال اليوم' : 'All day'
                      : <span>
                          {time(nextAlarmBlock.startMin)}
                          {nextAlarmBlock.durationMin > 0 && <> – {time(nextAlarmBlock.startMin + nextAlarmBlock.durationMin)}</>}
                        </span>
                    : guestNextPrayer && time(guestNextPrayer.prayer.adhanMinutes)}
                </div>
              )}
              <h2 className="text-xl sm:text-2xl font-semibold text-ink leading-snug [overflow-wrap:anywhere]">
                <bdi>{title}</bdi>
              </h2>
              {!isMobile && secondary}
            </div>
            {isMobile && (
              <div className="flex min-h-11 items-center">
                <PomodoroHeroButton compact pomodoro={pomodoro} onOpenPomodoro={onOpenPomodoro} />
              </div>
            )}
          </div>

          {hasFocus ? (
            <HeroCountdownClock
              activeTimeZone={activeTimeZone}
              language={language}
              calendarConnected={calendarConnected}
              nextAlarmBlock={nextAlarmBlock}
              isNextBlockHappeningNow={isNextBlockHappeningNow}
              guestNextPrayer={guestNextPrayer}
            />
          ) : (
            <p className="text-sm text-[var(--text-muted)]">
              {calendarConnected
                ? ar ? 'لا أحداث متبقية اليوم' : 'No more events today'
                : ar ? 'سجّل الدخول لعرض جدولك' : 'Sign in to view your schedule'}
            </p>
          )}

          {!isMobile && (
            <div className="flex flex-wrap justify-end gap-2 max-lg:flex-col">
              <PomodoroHeroButton pomodoro={pomodoro} onOpenPomodoro={onOpenPomodoro} />
              {complete}
            </div>
          )}
        </div>

        {isMobile && (secondary || complete) && (
          <div className="flex min-w-0 items-center justify-between gap-2">
            {secondary}
            {complete}
          </div>
        )}

        {hasFocus && (
          <div
            className="h-px bg-track"
            role="progressbar"
            aria-label={ar ? 'تقدم الحدث' : 'Event progress'}
            aria-valuenow={heroProgressPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full bg-[var(--dr-aqua)] transition-transform duration-500 ease-out motion-reduce:transition-none ${ar ? 'origin-right' : 'origin-left'}`}
              style={{ transform: `scaleX(${Math.max(0, Math.min(1, heroProgressPct / 100))})` }}
            />
          </div>
        )}
        <HeroPrayerStrip
          language={language}
          prayers={prayers}
          showLivePrayer={prayersReady ?? calendarConnected}
          nowMinutes={nowMinutes}
          nextObligatoryPrayerId={nextObligatoryPrayerId}
          locationResolutionState={locationResolutionState}
        />
      </section>
    </ErrorBoundary>
  );
});

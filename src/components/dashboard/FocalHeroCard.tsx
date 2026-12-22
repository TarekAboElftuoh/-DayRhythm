import React from 'react';
import { Pressable } from '../ui/Pressable';
import { PomodoroHeroButton } from './PomodoroHeroButton';
import { CalendarClock } from 'lucide-react';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, PomodoroState, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { HeroCountdownClock } from './HeroCountdownClock';
import { HeroPrayerStrip } from './HeroPrayerStrip';
import { FluentEmoji } from '../FluentEmoji';
import { TimeRange, TimeText } from '../ui/TimeText';
import { HeroDayRibbon } from './HeroDayRibbon';

function formatHeroPrayerLabel(title: string, prayers: readonly PrayerTimeItem[]): string {
  const match = title.match(/^أذان\s*-\s*\d+\s*د(?:\s*·\s*(.+))?$/);
  if (!match) return title;
  const name = match[1];
  const prayer = prayers.find((p) => p.nameAr === name);
  const lead = prayer ? prayer.adhanMinutes - prayer.alarmMinutes : 0;
  const label = name ? `أذان ${name}` : 'أذان';
  return lead > 0 ? `${label} · قبل ${lead} د` : label;
}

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
  nextObligatoryPrayerId: string | null;
  isNextBlockHappeningNow: boolean;
  nextAlarmDisplay: { title: string; detail: string };
  guestNextPrayer: { prayer: PrayerTimeItem; targetSec: number } | null;
}

export const FocalHeroCard = React.memo(function FocalHeroCard(props: FocalHeroCardProps) {
  const {
    language, prayers, pomodoro,
    onOpenPomodoro, calendarConnected, prayersReady, locationResolutionState,
    activeTimeZone,
    setConfirmHeroCompleteId, nowMinutes,
    nextAlarmBlock, nextObligatoryPrayerId, isNextBlockHappeningNow, nextAlarmDisplay,
    guestNextPrayer,
  } = props;
  const heroEmoji = nextAlarmBlock?.emojiPair ?? guestNextPrayer?.prayer.emojiPair ?? null;
  const detailText = nextAlarmBlock ? nextAlarmDisplay.detail.trim() : '';
  const canComplete = Boolean(nextAlarmBlock && !nextAlarmBlock.isAnchor);
  const nextPrayer = nextAlarmBlock && (nextAlarmBlock.source === 'prayer' || nextAlarmBlock.id.startsWith('prayer_'))
    ? prayers.find((p) => `prayer_${p.id}` === nextAlarmBlock.id)
    : undefined;
  // Prayer events start at the adhan, matching the time range above. All-day events have no place on the ribbon.
  const ribbonStart = nextPrayer?.adhanMinutes ?? nextAlarmBlock?.startMin ?? 0;
  const ribbonSpan = nextAlarmBlock
    ? nextAlarmBlock.isAllDay ? null : {
      startMin: ribbonStart,
      durationMin: nextAlarmBlock.durationMin > 0 ? nextAlarmBlock.startMin + nextAlarmBlock.durationMin - ribbonStart : 0,
      running: isNextBlockHappeningNow,
    }
    : guestNextPrayer ? { startMin: guestNextPrayer.prayer.adhanMinutes, durationMin: 0, running: false } : null;
  return (
    <>
      <ErrorBoundary sectionTitle="المتابعة اللحظية" compact>
        <section className="glass-card rounded-2xl border p-3.5 sm:p-4 space-y-2.5">
          <div className={`grid min-w-0 gap-x-3 gap-y-2 lg:items-center ${canComplete
            ? 'lg:grid-cols-[minmax(0,1fr)_auto_auto]' : 'lg:grid-cols-[minmax(0,1fr)_auto]'}`}>
            <div className="min-w-0 flex-1 space-y-1">
              {(nextAlarmBlock || guestNextPrayer) && (
                <p
                  className={`dr-phone-meta text-[13px] leading-4 font-semibold ${
                    isNextBlockHappeningNow ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {isNextBlockHappeningNow ? 'الآن' : language === 'ar' ? 'القادم' : 'Up Next'}
                </p>
              )}

              <div className="flex items-start justify-between gap-3 sm:justify-start">
                <div className="min-w-0 flex-1 sm:flex-initial">
                  <h2 className="dr-phone-title text-lg sm:text-xl font-semibold text-ink leading-snug break-words text-balance">
                    {nextAlarmBlock
                      ? formatHeroPrayerLabel(nextAlarmDisplay.title, prayers)
                      : guestNextPrayer
                        ? language === 'ar'
                          ? `أذان ${guestNextPrayer.prayer.nameAr}`
                          : `${guestNextPrayer.prayer.nameEn} adhan`
                        : language === 'ar' ? 'نظرة على اليوم' : 'Today'}
                  </h2>
                  {detailText && (
                    <p className="dr-phone-meta text-[13px] text-[var(--text-muted)] mt-0.5 leading-5 line-clamp-1">
                      {detailText}
                    </p>
                  )}
                  {(nextAlarmBlock || guestNextPrayer) && (
                    <div className="font-mono-tabular dr-phone-meta text-[13px] text-[var(--text-muted)] mt-0.5">
                      {nextAlarmBlock
                        ? nextAlarmBlock.isAllDay
                          ? 'طوال اليوم'
                          : nextPrayer
                            ? <>
                              {nextAlarmBlock.durationMin !== 0 ? (
                                <TimeRange from={formatMinutes12h(nextPrayer.adhanMinutes, language)} to={formatMinutes12h(nextAlarmBlock.startMin + nextAlarmBlock.durationMin, language)} />
                              ) : <TimeText value={formatMinutes12h(nextPrayer.adhanMinutes, language)} />}
                              {nextPrayer.alarmMinutes !== nextPrayer.adhanMinutes && (
                                <> · {language === 'ar' ? 'تنبيه' : 'Alert'} <TimeText value={formatMinutes12h(nextPrayer.alarmMinutes, language)} /></>
                              )}
                            </>
                            : <>
                              {nextAlarmBlock.durationMin !== 0 ? (
                                <TimeRange from={formatMinutes12h(nextAlarmBlock.startMin, language)} to={formatMinutes12h(nextAlarmBlock.startMin + nextAlarmBlock.durationMin, language)} />
                              ) : <TimeText value={formatMinutes12h(nextAlarmBlock.startMin, language)} />}
                              {nextAlarmBlock.durationMin > 0 && ` · ${formatDurationAr(nextAlarmBlock.durationMin)}`}
                            </>
                        : guestNextPrayer
                          ? <>
                            <TimeText value={formatMinutes12h(guestNextPrayer.prayer.adhanMinutes, language)} />
                            {guestNextPrayer.prayer.alarmMinutes !== guestNextPrayer.prayer.adhanMinutes && (
                              <> · {language === 'ar' ? 'تنبيه' : 'Alert'} <TimeText value={formatMinutes12h(guestNextPrayer.prayer.alarmMinutes, language)} /></>
                            )}
                          </>
                          : null}
                    </div>
                  )}
                </div>
                {heroEmoji ? (
                  <FluentEmoji emoji={heroEmoji} size={32} className="shrink-0 mt-0.5" />
                ) : (nextAlarmBlock || guestNextPrayer) && (
                  <CalendarClock size={24} strokeWidth={1.5} className="shrink-0 mt-0.5 text-[var(--text-muted)]" aria-hidden="true" />
                )}
              </div>
            </div>

            <div className="flex min-w-0 items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)] sm:border-t-0 sm:pt-0 sm:w-fit sm:justify-end sm:justify-self-end sm:gap-3">
              <HeroCountdownClock
                activeTimeZone={activeTimeZone}
                language={language}
                calendarConnected={calendarConnected}
                nextAlarmBlock={nextAlarmBlock}
                isNextBlockHappeningNow={isNextBlockHappeningNow}
                guestNextPrayer={guestNextPrayer}
              />
              <PomodoroHeroButton pomodoro={pomodoro} onOpenPomodoro={onOpenPomodoro} />
            </div>

            <HeroDayRibbon
              className="order-last lg:order-none col-span-full lg:row-start-2"
              language={language}
              nowMinutes={nowMinutes}
              prayers={(prayersReady ?? calendarConnected) ? prayers : []}
              span={ribbonSpan}
            />

            {nextAlarmBlock && canComplete && (
              <Pressable
                type="button"
                onClick={() => setConfirmHeroCompleteId(nextAlarmBlock.id)}
                className="lg:col-start-3 lg:row-start-1 glass-btn glass-btn--primary min-h-11 px-2 sm:px-4 py-2 rounded-xl text-[13px] md:text-sm font-semibold cursor-pointer whitespace-nowrap flex items-center justify-center"
              >
                {language === 'ar' ? 'إنجاز المهمة' : 'Mark done'}
              </Pressable>
            )}
          </div>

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
    </>
  );
});

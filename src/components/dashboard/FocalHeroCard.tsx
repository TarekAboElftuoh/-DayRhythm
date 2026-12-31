import React from 'react';
import { Pressable } from '../ui/Pressable';
import { PomodoroHeroButton } from './PomodoroHeroButton';
import { CalendarClock } from 'lucide-react';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, PomodoroState, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { HeroCountdownClock } from './HeroCountdownClock';
import { HeroPrayerStrip } from './HeroPrayerStrip';
import { FluentEmoji } from '../FluentEmoji';
import { TimeRange, TimeText } from '../ui/TimeText';
import { useTr, formatDurationUi } from '../../engines/i18nLive';

function formatHeroPrayerLabel(
  title: string, prayers: readonly PrayerTimeItem[], tr: <T>(ar: T, en: T) => T,
): React.ReactNode {
  const match = title.match(/^أذان\s*-\s*\d+\s*د(?:\s*·\s*(.+))?$/);
  if (!match) {
    // Prayer blocks are titled in Arabic by the engine.
    const named = prayers.find((p) => title === `أذان ${p.nameAr}`);
    return named ? tr(title, `${named.nameEn} adhan`) : title;
  }
  const name = match[1];
  const prayer = prayers.find((p) => p.nameAr === name);
  const lead = prayer ? prayer.adhanMinutes - prayer.alarmMinutes : 0;
  const english = prayer?.nameEn ?? name;
  const label = name ? tr(`أذان ${name}`, `${english} adhan`) : tr('أذان', 'Adhan');
  if (lead <= 0) return label;
  const minutes = <bdi dir="ltr">{lead}</bdi>;
  return tr(<>{label} · قبل {minutes} د</>, <>{label} · {minutes}m before</>);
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
  heroProgressPct: number;
}

export const FocalHeroCard = React.memo(function FocalHeroCard(props: FocalHeroCardProps) {
  const {
    language, prayers, pomodoro,
    onOpenPomodoro, calendarConnected, prayersReady, locationResolutionState,
    activeTimeZone,
    setConfirmHeroCompleteId, nowMinutes,
    nextAlarmBlock, nextObligatoryPrayerId, isNextBlockHappeningNow, nextAlarmDisplay,
    guestNextPrayer, heroProgressPct,
  } = props;
  const tr = useTr();
  const heroEmoji = nextAlarmBlock?.emojiPair ?? guestNextPrayer?.prayer.emojiPair ?? null;
  const detailText = nextAlarmBlock ? nextAlarmDisplay.detail.trim() : '';
  const canComplete = Boolean(nextAlarmBlock && !nextAlarmBlock.isAnchor);
  const nextPrayer = nextAlarmBlock && (nextAlarmBlock.source === 'prayer' || nextAlarmBlock.id.startsWith('prayer_'))
    ? prayers.find((p) => `prayer_${p.id}` === nextAlarmBlock.id)
    : undefined;
  return (
    <>
      <ErrorBoundary sectionTitle={tr('المتابعة اللحظية', 'Live tracking')} compact>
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
                  {isNextBlockHappeningNow ? tr('الآن', 'Now') : language === 'ar' ? 'القادم' : 'Up Next'}
                </p>
              )}

              <div className="flex items-start justify-between gap-3 sm:justify-start">
                <div className="min-w-0 flex-1 sm:flex-initial">
                  <h2 className="dr-phone-title text-lg sm:text-xl font-semibold text-ink leading-snug break-words text-balance">
                    {nextAlarmBlock
                      ? formatHeroPrayerLabel(nextAlarmDisplay.title, prayers, tr)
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
                          ? tr('طوال اليوم', 'All day')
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
                              {nextAlarmBlock.durationMin > 0 && ` · ${formatDurationUi(nextAlarmBlock.durationMin)}`}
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

            <div
              className="order-last lg:order-none col-span-full lg:row-start-2 h-[2px] w-full rounded-full bg-[var(--dr-aqua)]/10 sun:bg-track overflow-hidden"
              role="progressbar"
              aria-label={language === 'ar' ? 'تقدم الحدث' : 'Event progress'}
              aria-valuenow={heroProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full w-full rounded-full bg-[var(--dr-aqua)] transition-transform duration-[600ms] ease-out motion-reduce:transition-none ${language === 'ar' ? 'origin-right' : 'origin-left'}`}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, heroProgressPct / 100))})` }}
              />
            </div>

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

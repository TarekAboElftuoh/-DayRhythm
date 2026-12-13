import React from 'react';
import { Pressable } from '../ui/Pressable';
import { PomodoroHeroButton } from './PomodoroHeroButton';
import { CalendarClock } from 'lucide-react';
import { SunlightCard } from '../SunlightCard';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { ComputedSunlightSession } from '../../engines/sunlightEngine';
import type { AppLanguage, PomodoroState, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { HeroCountdownClock } from './HeroCountdownClock';
import { HeroPrayerStrip } from './HeroPrayerStrip';
import { FluentEmoji } from '../FluentEmoji';
import { useIsMobileViewport } from '../lifeProfile/types';

const EMPTY_SUNLIGHT_SESSIONS: ComputedSunlightSession[] = [];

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
  sunlightSessions?: ComputedSunlightSession[];
  sunlightEnabled?: boolean;
  cardSurface: string;
  setConfirmHeroCompleteId: (id: string | null) => void;
  nowMinutes: number;
  nextAlarmBlock: ScheduleBlock | null;
  /** Small second line of "القادم": countdown to what else is coming. */
  upNextSecond: { emoji: string; title: string; inMin: number } | null;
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
    activeTimeZone, sunlightSessions = EMPTY_SUNLIGHT_SESSIONS, sunlightEnabled = false,
    cardSurface, setConfirmHeroCompleteId, nowMinutes,
    nextAlarmBlock, upNextSecond, nextObligatoryPrayerId, isNextBlockHappeningNow, nextAlarmDisplay,
    guestNextPrayer, heroProgressPct,
  } = props;
  const heroEmoji = nextAlarmBlock?.emojiPair ?? guestNextPrayer?.prayer.emojiPair ?? null;
  const isMobile = useIsMobileViewport();
  const canComplete = Boolean(nextAlarmBlock && !nextAlarmBlock.isAnchor);
  return (
    <>
      <ErrorBoundary sectionTitle="المتابعة اللحظية" compact>
        <section className="glass-card rounded-2xl border p-4 sm:p-5 space-y-4">
          <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:items-center lg:gap-x-6">
            <div className="min-w-0 flex-1 space-y-2">
              {(isMobile || nextAlarmBlock || guestNextPrayer) && (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] text-[var(--dr-aqua)] font-semibold">
                    {nextAlarmBlock || guestNextPrayer
                      ? isNextBlockHappeningNow ? 'الآن' : language === 'ar' ? 'القادم' : 'Up Next'
                      : ''}
                  </p>
                  {isMobile && <PomodoroHeroButton compact pomodoro={pomodoro} onOpenPomodoro={onOpenPomodoro} />}
                </div>
              )}

              <div className="flex items-start gap-3">
                {heroEmoji ? (
                  <FluentEmoji emoji={heroEmoji} size={32} className="shrink-0 mt-1" />
                ) : (nextAlarmBlock || guestNextPrayer) && (
                  <CalendarClock size={24} strokeWidth={1.5} className="shrink-0 mt-1 text-[var(--text-muted)]" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl sm:text-2xl font-semibold text-ink leading-snug break-words text-balance">
                    {nextAlarmBlock
                      ? formatHeroPrayerLabel(nextAlarmDisplay.title, prayers)
                      : guestNextPrayer
                        ? language === 'ar'
                          ? `أذان ${guestNextPrayer.prayer.nameAr}`
                          : `${guestNextPrayer.prayer.nameEn} adhan`
                        : language === 'ar' ? 'نظرة على اليوم' : 'Today'}
                  </h2>
                  {nextAlarmBlock && nextAlarmDisplay.detail && (
                    <p className="text-[13px] text-[var(--text-muted)] mt-1 leading-relaxed line-clamp-1">
                      {nextAlarmDisplay.detail}
                    </p>
                  )}
                  {(nextAlarmBlock || guestNextPrayer) && (
                    <div className="font-mono-tabular text-[13px] text-[var(--text-muted)] mt-1">
                      {nextAlarmBlock
                        ? nextAlarmBlock.isAllDay
                          ? 'طوال اليوم'
                          : <>
                            <bdi dir="ltr">{formatMinutes12h(nextAlarmBlock.startMin, language)}</bdi>
                            {nextAlarmBlock.durationMin !== 0 && (
                              <> – <bdi dir="ltr">{formatMinutes12h(nextAlarmBlock.startMin + nextAlarmBlock.durationMin, language)}</bdi></>
                            )}
                            {nextAlarmBlock.durationMin > 0 && ` · ${formatDurationAr(nextAlarmBlock.durationMin)}`}
                          </>
                        : guestNextPrayer
                          ? <>
                            <bdi dir="ltr">{formatMinutes12h(guestNextPrayer.prayer.adhanMinutes, language)}</bdi>
                            {guestNextPrayer.prayer.alarmMinutes !== guestNextPrayer.prayer.adhanMinutes && (
                              <> · {language === 'ar' ? 'التنبيه' : 'alarm'} <bdi dir="ltr">{formatMinutes12h(guestNextPrayer.prayer.alarmMinutes, language)}</bdi></>
                            )}
                          </>
                          : null}
                    </div>
                  )}
                  {upNextSecond && (
                    <div className="flex items-center gap-2 min-w-0 text-[13px] text-[var(--text-muted)] mt-1">
                      <FluentEmoji emoji={upNextSecond.emoji} size={14} className="shrink-0" />
                      <span className="truncate">
                        {formatHeroPrayerLabel(upNextSecond.title, prayers)} · {upNextSecond.inMin > 0 ? `بعد ${formatDurationAr(upNextSecond.inMin)}` : 'الآن'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <HeroCountdownClock
              activeTimeZone={activeTimeZone}
              language={language}
              calendarConnected={calendarConnected}
              nextAlarmBlock={nextAlarmBlock}
              isNextBlockHappeningNow={isNextBlockHappeningNow}
              guestNextPrayer={guestNextPrayer}
            />

            <div
              className="sm:col-span-2 lg:col-span-3 lg:row-start-2 h-[2px] w-full rounded-full bg-[var(--dr-aqua)]/10 sun:bg-track overflow-hidden"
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

            {(!isMobile || canComplete) && (
            <div className="grid grid-cols-2 max-md:grid-cols-1 sm:col-span-2 sm:w-72 lg:col-span-1 lg:col-start-3 lg:row-start-1 items-stretch gap-2">
              {!isMobile && <PomodoroHeroButton pomodoro={pomodoro} onOpenPomodoro={onOpenPomodoro} />}
              {nextAlarmBlock && !nextAlarmBlock.isAnchor && (
                <Pressable
                  type="button"
                  onClick={() => setConfirmHeroCompleteId(nextAlarmBlock.id)}
                  className="col-start-2 max-md:col-start-auto glass-btn glass-btn--primary min-h-[44px] px-2 sm:px-4 py-2 rounded-xl text-[13px] md:text-sm font-semibold cursor-pointer whitespace-nowrap flex items-center justify-center gap-2"
                >
                  {language === 'ar' ? 'إنجاز المهمة' : 'Mark done'}
                </Pressable>
              )}
            </div>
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

      <SunlightCard
        sessions={sunlightSessions}
        enabled={sunlightEnabled}
        activeTimeZone={activeTimeZone}
        cardSurface={cardSurface}
      />
    </>
  );
});

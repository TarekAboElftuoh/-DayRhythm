import React, { useRef } from 'react';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { Pressable } from '../ui/Pressable';
import { PomodoroHeroButton } from './PomodoroHeroButton';
import { Check, MessageSquare } from 'lucide-react';
import { SunlightCard } from '../SunlightCard';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { ComputedSunlightSession } from '../../engines/sunlightEngine';
import type { AppLanguage, PomodoroState, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { formatDurationLabel } from './DashboardShared';
import { HeroCountdownClock } from './HeroCountdownClock';
import { HeroPrayerStrip } from './HeroPrayerStrip';
import { FluentEmoji } from '../FluentEmoji';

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
  onOpenAssistant: () => void;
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
    onOpenPomodoro, calendarConnected, prayersReady, locationResolutionState, onOpenAssistant,
    activeTimeZone, sunlightSessions = EMPTY_SUNLIGHT_SESSIONS, sunlightEnabled = false,
    cardSurface, setConfirmHeroCompleteId, nowMinutes,
    nextAlarmBlock, upNextSecond, nextObligatoryPrayerId, isNextBlockHappeningNow, nextAlarmDisplay,
    guestNextPrayer, heroProgressPct,
  } = props;
  // rect cached on enter so pointermove only writes CSS vars (no layout reads per frame)
  const heroRect = useRef<DOMRect | null>(null);
  return (
    <MotionMaxScope>
      {/* 3. FOCAL HERO COMMAND CENTER — Swiss-Watch Hero + Ultra-Thin Progress + 5 Prayers */}
      <ErrorBoundary sectionTitle="المتابعة اللحظية" compact>
      <section
        className="glass-card glass-spotlight rounded-2xl border p-3.5 sm:p-6 space-y-5"
        onPointerEnter={(e) => {
          if (e.pointerType !== 'mouse') return;
          heroRect.current = e.currentTarget.getBoundingClientRect();
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse') return;
          const r = heroRect.current ?? (heroRect.current = e.currentTarget.getBoundingClientRect());
          e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
          e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
        }}
        onPointerLeave={() => { heroRect.current = null; }}
      >
          {/* Primary Focus: Current / Next Event + Oversized Tabular Countdown */}
          <div className="flex flex-col gap-4 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-6">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isNextBlockHappeningNow ? 'bg-[var(--dr-aqua)] animate-pulse' : 'bg-[var(--dr-aqua)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-[var(--dr-aqua)] font-semibold">
                    {isNextBlockHappeningNow
                      ? 'الآن'
                      : language === 'ar'
                        ? 'القادم'
                        : 'Up Next'}
                  </span>
                </div>

                <div className="flex items-start gap-3">
                  <FluentEmoji emoji={nextAlarmBlock?.emojiPair ?? guestNextPrayer?.prayer.emojiPair ?? '✅'} size={32} className="shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] leading-snug break-words text-balance">
                      {nextAlarmBlock
                        ? formatHeroPrayerLabel(nextAlarmDisplay.title, prayers)
                        : calendarConnected
                          ? 'أنجزت مهام اليوم'
                          : guestNextPrayer
                            ? language === 'ar'
                              ? `أذان ${guestNextPrayer.prayer.nameAr}`
                              : `${guestNextPrayer.prayer.nameEn} adhan`
                            : <>اربط حساب <bdi dir="ltr">Google</bdi> للبدء</>}
                    </h2>
                    {nextAlarmBlock && nextAlarmDisplay.detail && (
                      <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed line-clamp-1">
                        {nextAlarmDisplay.detail}
                      </p>
                    )}
                    <div className="font-mono-tabular text-xs text-[var(--text-muted)] mt-1">
                      {nextAlarmBlock
                        ? nextAlarmBlock.isAllDay
                          ? 'طوال اليوم'
                          : <>
                            <bdi>{formatMinutes12h(nextAlarmBlock.startMin, language)}</bdi>
                            {nextAlarmBlock.durationMin !== 0 && (
                              <> – <bdi>{formatMinutes12h(nextAlarmBlock.startMin + nextAlarmBlock.durationMin, language)}</bdi></>
                            )}
                            {' · '}{formatDurationLabel(nextAlarmBlock.durationMin)}
                          </>
                        : guestNextPrayer
                          ? <>
                            <bdi>{formatMinutes12h(guestNextPrayer.prayer.adhanMinutes, language)}</bdi>
                            {guestNextPrayer.prayer.alarmMinutes !== guestNextPrayer.prayer.adhanMinutes && (
                              <> · {language === 'ar' ? 'التنبيه' : 'alarm'} <bdi>{formatMinutes12h(guestNextPrayer.prayer.alarmMinutes, language)}</bdi></>
                            )}
                            {' · '}{language === 'ar' ? 'سجّل الدخول لعرض جدولك' : 'sign in for your schedule'}
                          </>
                          : 'سجّل الدخول لعرض جدولك الفعلي'}
                    </div>
                    {upNextSecond && (
                      <div className="flex items-center gap-1.5 min-w-0 text-xs text-[var(--text-muted)] mt-1">
                        <FluentEmoji emoji={upNextSecond.emoji} size={14} className="shrink-0" />
                        <span className="truncate">
                          {formatHeroPrayerLabel(upNextSecond.title, prayers)} · {upNextSecond.inMin > 0 ? `بعد ${formatDurationLabel(upNextSecond.inMin)}` : 'الآن'}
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
            </div>

            {/* Ultra-Thin Swiss-Watch Progress Bar */}
            <div
              className="h-[2px] w-full rounded-full bg-[var(--dr-aqua)]/10 [html.theme-sun_&]:bg-[var(--sun-track)] overflow-hidden"
              role="progressbar"
              aria-valuenow={heroProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full w-full rounded-full bg-[var(--dr-aqua)] transition-transform duration-[600ms] ease-out motion-reduce:transition-none ${language === 'ar' ? 'origin-right' : 'origin-left'}`}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, heroProgressPct / 100))})` }}
              />
            </div>

            {/* Single Primary Accent CTA + Quiet Secondary Controls */}
            <div className="grid grid-flow-col auto-cols-fr md:auto-cols-max md:justify-start items-stretch gap-1.5 sm:gap-2">
              {/* Fixed-time items (prayers/anchors) can never be marked done */}
              {nextAlarmBlock && !nextAlarmBlock.isAnchor && (
                <Pressable
                  type="button"
                  onClick={() => setConfirmHeroCompleteId(nextAlarmBlock.id)}
                  className="glass-btn glass-btn--primary min-h-[44px] sm:min-h-[38px] px-2 sm:px-4 py-1.5 rounded-xl text-xs sm:text-xs md:text-sm font-bold cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5"
                >
                  <Check size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                  <span>تم الإنجاز</span>
                </Pressable>
              )}

              <PomodoroHeroButton pomodoro={pomodoro} onOpenPomodoro={onOpenPomodoro} />

              <Pressable
                type="button"
                onClick={onOpenAssistant}
                className={`glass-btn min-h-[44px] sm:min-h-[38px] px-2 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-xs md:text-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  nextAlarmBlock ? 'font-medium' : 'glass-btn--primary font-bold'
                }`}
              >
                <MessageSquare strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                <span className="sm:hidden"><bdi dir="ltr">Gemini</bdi></span>
                <span className="hidden sm:inline">شات <bdi dir="ltr">Gemini</bdi></span>
              </Pressable>
            </div>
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
    </MotionMaxScope>
  );
});

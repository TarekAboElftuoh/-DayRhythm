import React, { useRef } from 'react';
import { m } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { Pressable } from '../ui/Pressable';
import { Timer, Volume2, MessageSquare } from 'lucide-react';
import { SunlightCard } from '../SunlightCard';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { t } from '../../engines/i18n';
import type { ComputedSunlightSession } from '../../engines/sunlightEngine';
import type { AppLanguage, PomodoroState, PrayerTimeItem, ScheduleBlock, SunlightSessionId } from '../../types/dayrhythm';
import { formatDurationLabel } from './DashboardShared';
import { HeroCountdownClock } from './HeroCountdownClock';
import { FluentEmoji } from '../FluentEmoji';

// shared spring feel for hero actions
const PRESS = { whileTap: { scale: 0.965 }, whileHover: { y: -1 }, transition: { type: 'spring', stiffness: 380, damping: 30 } } as const;
const EMPTY_SUNLIGHT_SESSIONS: ComputedSunlightSession[] = [];

export interface FocalHeroCardProps {
  language: AppLanguage;
  adhanOverrideSilent: boolean;
  onToggleAdhanOverrideSilent: () => void;
  onTestAdhanChime: () => void;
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
  onSnoozeSunlight?: (sessionId: SunlightSessionId) => void;
  onSunlightSessionEnd?: (sessionId: SunlightSessionId) => void;
  cardSurface: string;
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
    language, adhanOverrideSilent, onToggleAdhanOverrideSilent, onTestAdhanChime, prayers, pomodoro,
    onOpenPomodoro, calendarConnected, prayersReady, locationResolutionState, onOpenAssistant,
    activeTimeZone, sunlightSessions = EMPTY_SUNLIGHT_SESSIONS, sunlightEnabled = false,
    onSnoozeSunlight, onSunlightSessionEnd, cardSurface, setConfirmHeroCompleteId, nowMinutes,
    nextAlarmBlock, nextObligatoryPrayerId, isNextBlockHappeningNow, nextAlarmDisplay,
    guestNextPrayer, heroProgressPct,
  } = props;
  // rect cached on enter so pointermove only writes CSS vars (no layout reads per frame)
  const heroRect = useRef<DOMRect | null>(null);
  return (
    <MotionMaxScope>
      {/* 3. FOCAL HERO COMMAND CENTER — Swiss-Watch Hero + Ultra-Thin Progress + 5 Prayers */}
      <ErrorBoundary sectionTitle="المتابعة اللحظية" compact>
      <section
        className="glass-card glass-spotlight rounded-2xl border p-5 sm:p-6 space-y-5"
        onPointerEnter={(e) => { heroRect.current = e.currentTarget.getBoundingClientRect(); }}
        onPointerMove={(e) => {
          const r = heroRect.current ?? (heroRect.current = e.currentTarget.getBoundingClientRect());
          e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
          e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
        }}
        onPointerLeave={() => { heroRect.current = null; }}
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-6 items-center">
          {/* Primary Focus: Current / Next Event + Oversized Tabular Countdown */}
          <div className="md:col-span-6 flex flex-col justify-between gap-4 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isNextBlockHappeningNow ? 'bg-[var(--dr-aqua)] animate-pulse' : 'bg-[var(--dr-aqua)]/80'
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
                  {nextAlarmBlock?.isAnchor && (
                    <>
                      <span className="text-zinc-500">·</span>
                      <span className="text-zinc-400">{t(language, 'adhanLeadTag')}</span>
                    </>
                  )}
                </div>

                <div className="flex items-start gap-3">
                  <FluentEmoji emoji={nextAlarmBlock?.emojiPair ?? guestNextPrayer?.prayer.emojiPair ?? '✅'} size={32} className="shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug break-words text-balance">
                      {nextAlarmBlock
                        ? nextAlarmDisplay.title
                        : calendarConnected
                          ? 'أنجزت مهام اليوم'
                          : guestNextPrayer
                            ? language === 'ar'
                              ? `أذان ${guestNextPrayer.prayer.nameAr}`
                              : `${guestNextPrayer.prayer.nameEn} adhan`
                            : 'اربط حساب Google للبدء'}
                    </h2>
                    {nextAlarmBlock && nextAlarmDisplay.detail && (
                      <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed line-clamp-1">
                        {nextAlarmDisplay.detail}
                      </p>
                    )}
                    <div className="font-mono-tabular text-xs text-zinc-400 mt-1">
                      {nextAlarmBlock
                        ? nextAlarmBlock.isAllDay
                          ? 'طوال اليوم'
                          : nextAlarmBlock.durationMin === 0
                            ? `${formatMinutes12h(nextAlarmBlock.startMin, language)} · ${formatDurationLabel(0)}`
                            : `${formatMinutes12h(nextAlarmBlock.startMin, language)} – ${formatMinutes12h(nextAlarmBlock.startMin + nextAlarmBlock.durationMin, language)} · ${formatDurationLabel(nextAlarmBlock.durationMin)}`
                        : guestNextPrayer
                          ? `${formatMinutes12h(guestNextPrayer.prayer.adhanMinutes, language)} · ${
                              language === 'ar' ? 'التنبيه' : 'alarm'
                            } ${formatMinutes12h(guestNextPrayer.prayer.alarmMinutes, language)} · ${
                              language === 'ar' ? 'سجّل الدخول لعرض جدولك' : 'sign in for your schedule'
                            }`
                          : 'سجّل الدخول لعرض جدولك الفعلي'}
                    </div>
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
              className="h-[2px] w-full rounded-full bg-[var(--dr-aqua)]/10 overflow-hidden"
              role="progressbar"
              aria-valuenow={heroProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <m.div
                className={`h-full w-full rounded-full bg-[var(--dr-aqua)] ${language === 'ar' ? 'origin-right' : 'origin-left'}`}
                initial={false}
                animate={{ scaleX: Math.max(0, Math.min(1, heroProgressPct / 100)) }}
                transition={{ duration: 0.6, ease: 'easeOut' }}
              />
            </div>

            {/* Single Primary Accent CTA + Quiet Secondary Controls */}
            <div
              className={`grid ${
                nextAlarmBlock && !nextAlarmBlock.isAnchor ? 'grid-cols-3' : 'grid-cols-2'
              } sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2`}
            >
              {/* Fixed-time items (prayers/anchors) can never be marked done */}
              {nextAlarmBlock && !nextAlarmBlock.isAnchor && (
                <Pressable
                  type="button"
                  onClick={() => setConfirmHeroCompleteId(nextAlarmBlock.id)}
                  className="glass-btn glass-btn--primary min-h-[44px] sm:min-h-[38px] px-2 sm:px-4 py-1.5 rounded-xl text-xs sm:text-xs md:text-sm font-bold cursor-pointer whitespace-nowrap flex items-center justify-center"
                >
                  ✓ تم الإنجاز
                </Pressable>
              )}

              <Pressable
                type="button"
                onClick={onOpenPomodoro}
                className="glass-btn min-h-[44px] sm:min-h-[38px] px-2 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-xs md:text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap font-mono-tabular"
              >
                <Timer strokeWidth={1.75} className="w-4 h-4 text-zinc-400 shrink-0" />
                <span>
                  {pomodoro.isRunning
                    ? `${Math.floor(pomodoro.remainingSeconds / 60)}:${String(pomodoro.remainingSeconds % 60).padStart(2, '0')}`
                    : 'بومودورو'}
                </span>
              </Pressable>

              <Pressable
                type="button"
                onClick={onOpenAssistant}
                className={`glass-btn min-h-[44px] sm:min-h-[38px] px-2 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-xs md:text-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  nextAlarmBlock ? 'font-medium' : 'glass-btn--primary font-bold'
                }`}
              >
                <MessageSquare strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">Gemini</span>
                <span className="hidden sm:inline">شات Gemini</span>
              </Pressable>
            </div>
          </div>

          {/* 5 Prayers Strip — Clean Horizontal Grid with Subtle Active Highlight */}
          <div className="md:col-span-6 md:border-r md:border-[var(--border-subtle)] md:pe-6 min-w-0">
            <div className="grid grid-cols-5 gap-1 sm:gap-2 text-center">
              {prayers
                .filter((p) => p.isObligatory)
                .map((p) => {
                  const showLivePrayer = prayersReady ?? calendarConnected;
                  const isNextPrayer = showLivePrayer && p.id === nextObligatoryPrayerId;
                  const isPassed = showLivePrayer && p.adhanMinutes < nowMinutes && !isNextPrayer;
                  return (
                    <div
                      key={p.id}
                      className={`relative isolate rounded-xl border py-2.5 px-0.5 sm:px-2 min-w-0 glass-card ${isPassed ? 'opacity-40' : ''}`}
                    >
                      {isNextPrayer && (
                        <m.div
                          layoutId="hero-next-prayer"
                          transition={PRESS.transition}
                          className="absolute -inset-px -z-10 rounded-xl glass-pill-active pointer-events-none"
                        />
                      )}
                      <FluentEmoji emoji={p.emojiPair.split(' ')[1] ?? p.emojiPair} size={16} />
                      <div
                        className={`text-xs md:text-xs mt-1.5 truncate ${
                          isNextPrayer ? 'font-bold text-white' : 'font-medium text-zinc-400'
                        }`}
                      >
                        {language === 'ar' ? p.nameAr : p.nameEn}
                      </div>
                      <div
                        className={`font-mono-tabular text-xs sm:text-sm font-semibold mt-0.5 whitespace-nowrap tracking-tight sm:tracking-normal ${
                          showLivePrayer
                            ? isNextPrayer
                              ? 'text-[var(--dr-aqua)]'
                              : 'text-zinc-200'
                            : 'text-zinc-500'
                        }`}
                      >
                        {showLivePrayer ? formatMinutes12h(p.alarmMinutes, language) : '00:00'}
                      </div>
                      <div className="font-mono-tabular text-xs sm:text-xs text-zinc-500 mt-0.5 whitespace-nowrap">
                        {showLivePrayer ? formatMinutes12h(p.adhanMinutes, language) : '00:00'}
                      </div>
                    </div>
                  );
                })}
            </div>

            {!(prayersReady ?? calendarConnected) && (
              <div className="mt-2 text-xs text-zinc-500 text-center">
                {locationResolutionState === 'resolving_gps'
                  ? 'جارٍ تحديد الموقع لحساب المواقيت...'
                  : 'بانتظار تحديد الموقع'}
              </div>
            )}

            <div className="mt-3 flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={onToggleAdhanOverrideSilent}
                className={`min-h-[36px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                  adhanOverrideSilent ? 'text-[var(--dr-aqua)]' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Volume2 strokeWidth={1.75} className="w-4 h-4" />
                <span>
                  نداء الأذان · {adhanOverrideSilent ? 'مفعّل' : 'صامت'}
                </span>
              </button>
              <button
                type="button"
                onClick={onTestAdhanChime}
                className="min-h-[36px] text-zinc-400 hover:text-[var(--dr-aqua)] transition-colors cursor-pointer"
              >
                تجربة الصوت
              </button>
            </div>
          </div>
        </div>
      </section>
      </ErrorBoundary>

      {onSnoozeSunlight && (
        <SunlightCard
          sessions={sunlightSessions}
          enabled={sunlightEnabled}
          activeTimeZone={activeTimeZone}
          cardSurface={cardSurface}
          onSnooze={onSnoozeSunlight}
          onSessionEnd={onSunlightSessionEnd}
        />
      )}
    </MotionMaxScope>
  );
});

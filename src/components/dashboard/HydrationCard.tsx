import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Droplets, Volume2, Bell, ChevronDown, ChevronUp, BarChart3 } from 'lucide-react';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { t } from '../../engines/i18n';
import type { AppLanguage, DailyRhythmPlan, HydrationDayLog, TaskSoundCategory, WeatherHydrationInfo } from '../../types/dayrhythm';
import { ChartLoadingFallback } from './DashboardShared';
import { Celebrate } from '../ui/Celebrate';
import { Pressable } from '../ui/Pressable';
const HydrationWeeklyChart = lazy(() => import('../HydrationWeeklyChart').then((m) => ({ default: m.HydrationWeeklyChart })));

type HydrationSlotItem = DailyRhythmPlan['hydrationSlots'][number];

export interface HydrationCardProps {
  language: AppLanguage;
  hydrationToday: HydrationDayLog;
  hydrationHistory: HydrationDayLog[];
  onToggleWaterSlot: (index: number) => void;
  cupSizeMl: number;
  isFastingToday: boolean;
  hydrationSlots: HydrationSlotItem[];
  onTriggerTaskAlert: (
    emoji: string,
    category: TaskSoundCategory,
    opts?: { bypassSanctuary?: boolean; privacyEmoji?: string }
  ) => void;
  weatherInfo: WeatherHydrationInfo | null;
  waterRemindersEnabled: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  onToggleWaterReminders: () => void;
  onRequestNotificationPermission: () => Promise<void>;
  cardSurface: string;
  showHydrationSchedule: boolean;
  setShowHydrationSchedule: React.Dispatch<React.SetStateAction<boolean>>;
  showWaterChart: boolean;
  setShowWaterChart: React.Dispatch<React.SetStateAction<boolean>>;
  scheduledHydrationSlots: HydrationSlotItem[];
  scheduledTargetCups: number;
  displayedCupsLogged: number;
  totalMl: number;
  targetMl: number;
  waterPct: number;
  nextWaterSlot: HydrationSlotItem | null;
}

export const HydrationCard = React.memo(function HydrationCard(props: HydrationCardProps) {
  const {
    language, hydrationToday, hydrationHistory, onToggleWaterSlot, cupSizeMl, isFastingToday,
    hydrationSlots, onTriggerTaskAlert, weatherInfo, waterRemindersEnabled, notificationPermission,
    onToggleWaterReminders, onRequestNotificationPermission, cardSurface, showHydrationSchedule,
    setShowHydrationSchedule, showWaterChart, setShowWaterChart, scheduledHydrationSlots,
    scheduledTargetCups, displayedCupsLogged, totalMl, targetMl, waterPct, nextWaterSlot,
  } = props;
  // Burst only when this view sees the goal reached from below (not when cloud sync lands at 100%).
  const prevWaterPctRef = useRef(waterPct);
  const [celebrateWater, setCelebrateWater] = useState(false);
  useEffect(() => {
    const prev = prevWaterPctRef.current;
    prevWaterPctRef.current = waterPct;
    setCelebrateWater(prev > 0 && prev < 100 && waterPct >= 100);
  }, [waterPct]);
  return (
    <>
          {/* 1. Hydration Card (Promoted to #1 in Support Column — highest tap frequency) */}
          <ErrorBoundary sectionTitle="الماء والترطيب" compact>
          <section className={`relative rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
            <Celebrate active={celebrateWater} />
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Droplets strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                <span>
                  {isFastingToday
                    ? 'الماء · الصيام'
                    : t(language, 'hydrationTitle')}
                </span>
              </h2>
              <div className="font-mono-tabular text-xs flex items-center gap-2">
                <span className="font-bold text-[var(--dr-aqua)]">
                  {displayedCupsLogged}/{scheduledTargetCups}
                </span>
                <span className="text-zinc-500">·</span>
                <span className="text-zinc-400">
                  {totalMl} / {targetMl} مل
                </span>
                <span className="text-zinc-500">·</span>
                <span className={waterPct >= 100 ? 'text-[var(--dr-success)] font-bold' : 'text-zinc-300'}>
                  {waterPct}%
                </span>
              </div>
            </div>

            {weatherInfo && weatherInfo.heatBonusMl > 0 && (
              <div className="text-xs font-mono-tabular text-amber-300">
                {weatherInfo.icon} +{weatherInfo.heatBonusMl} مل إضافية لحرارة اليوم ({weatherInfo.maxTempC}°C)
              </div>
            )}

            {/* Tactile Interactive Cup Progress Strip (Wraps comfortably on narrow phones, compact single-row on desktop) */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-1">
              {scheduledHydrationSlots.map((slotPlan, idx) => {
                const filled = Boolean(hydrationToday.slots[idx]);
                return (
                  <Pressable
                    key={slotPlan.cupIndex}
                    type="button"
                    onClick={() => onToggleWaterSlot(idx)}
                    title={`كوب ${idx + 1} · ${formatMinutes12h(slotPlan.timeMinutes, language)}`}
                    className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:flex-1 sm:h-9 sm:min-h-[36px] rounded-xl sm:rounded-xl font-mono-tabular text-xs sm:text-xs font-bold flex items-center justify-center cursor-pointer select-none ${
                      filled
                        ? 'bg-[var(--dr-aqua)] text-black hover:bg-[var(--dr-aqua-strong)]'
                        : 'bg-white/[0.04] border border-[var(--border-subtle)] text-zinc-400 hover:bg-white/[0.1] hover:text-white'
                    }`}
                  >
                    {idx + 1}
                  </Pressable>
                );
              })}
            </div>

            {/* Clean Next-Cup Reminder Line */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.07] text-xs">
              <div className="flex items-center gap-1.5 text-zinc-300 min-w-0">
                <Bell strokeWidth={1.75}
                  className={`w-4 h-4 shrink-0 ${
                    waterRemindersEnabled ? 'text-[var(--dr-aqua)]' : 'text-zinc-500'
                  }`}
                />
                {nextWaterSlot ? (
                  <span className="truncate font-mono-tabular">
                    كوب #{nextWaterSlot.cupIndex} ·{' '}
                    <strong className="text-[var(--dr-aqua)]">
                      {formatMinutes12h(nextWaterSlot.timeMinutes, language)}
                    </strong>
                  </span>
                ) : (
                  <span className="text-[var(--dr-success)] font-semibold">أتممت هدف اليوم ✓</span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onToggleWaterReminders}
                  className={`min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-1 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                    waterRemindersEnabled
                      ? 'border-[var(--dr-success)]/35 bg-[var(--dr-success)]/10 text-[var(--dr-success)]'
                      : 'border-white/10 text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {waterRemindersEnabled ? 'التنبيه مفعّل' : 'متوقف'}
                </button>
                {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={() => void onRequestNotificationPermission()}
                    className="min-h-[44px] sm:min-h-0 px-3 sm:px-2 py-1 rounded-xl border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 text-xs font-medium text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/20 cursor-pointer"
                  >
                    الإشعارات
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onTriggerTaskAlert('💧', 'water', {
                      bypassSanctuary: true,
                      privacyEmoji: '💧',
                    })
                  }
                  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-xl text-zinc-500 hover:text-[var(--dr-aqua)] hover:bg-white/[0.04] flex items-center justify-center cursor-pointer"
                  title="تجربة تنبيه كوب الماء"
                  aria-label="تجربة تنبيه كوب الماء"
                >
                  <Volume2 strokeWidth={1.75} className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Rolling 7-Day Water Log (always visible, auto-drops day 8) */}
            {hydrationHistory.length > 0 && (
              <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>سجل آخر 7 أيام</span>
                  <span className="font-mono-tabular text-[var(--dr-aqua)]">
                    {hydrationHistory.reduce((acc, d) => acc + d.cupsLogged, 0)} كوب ·{' '}
                    {hydrationHistory.filter((d) => d.cupsLogged >= Math.max(1, d.targetCups)).length}/7 هدف
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1 min-w-0">
                  {hydrationHistory.slice(-7).map((day, idx, arr) => {
                    const isTodayCell = idx === arr.length - 1;
                    const ratio = Math.min(1, day.cupsLogged / Math.max(1, day.targetCups));
                    const hitGoal = day.cupsLogged >= Math.max(1, day.targetCups);
                    return (
                      <div
                        key={day.dateKey || `${day.labelAr}-${idx}`}
                        title={`${day.labelAr}: ${day.cupsLogged} من ${day.targetCups} كوب`}
                        className={`min-w-0 rounded-xl border px-0.5 sm:px-1 py-1.5 text-center transition-colors ${
                          hitGoal
                            ? 'border-[var(--dr-success)]/35 bg-[var(--dr-success)]/10'
                            : isTodayCell
                              ? 'border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/[0.07]'
                              : 'border-white/[0.06] bg-white/[0.02]'
                        }`}
                      >
                        <div
                          className={`text-xs truncate ${
                            isTodayCell ? 'text-[var(--dr-aqua)] font-bold' : 'text-zinc-500'
                          }`}
                        >
                          {isTodayCell ? 'اليوم' : day.labelAr}
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden my-1">
                          <div
                            className={`h-full w-full rounded-full transition-transform duration-300 ${
                              language === 'ar' ? 'origin-right' : 'origin-left'
                            } ${hitGoal ? 'bg-[var(--dr-success)]' : 'bg-[var(--dr-aqua)]'}`}
                            style={{ transform: `scaleX(${ratio})` }}
                          />
                        </div>
                        <div
                          className={`font-mono-tabular text-xs font-bold ${
                            hitGoal
                              ? 'text-[var(--dr-success)]'
                              : day.cupsLogged > 0
                                ? 'text-zinc-200'
                                : 'text-zinc-500'
                          }`}
                        >
                          {day.cupsLogged}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* On-Demand Expanders: Cup Schedule & 7-Day Detailed Chart */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs">
              <button
                type="button"
                onClick={() => setShowHydrationSchedule((v) => !v)}
                className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 text-zinc-400 hover:text-[var(--dr-aqua)] flex items-center gap-1 cursor-pointer transition-colors"
              >
                <span>مواعيد الأكواب</span>
                {showHydrationSchedule ? (
                  <ChevronUp strokeWidth={1.75} className="w-4 h-4" />
                ) : (
                  <ChevronDown strokeWidth={1.75} className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowWaterChart((v) => !v)}
                className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 text-zinc-400 hover:text-[var(--dr-aqua)] flex items-center gap-1 cursor-pointer transition-colors"
              >
                <BarChart3 strokeWidth={1.75} className="w-4 h-4" />
                <span>تفاصيل 7 أيام</span>
                {showWaterChart ? (
                  <ChevronUp strokeWidth={1.75} className="w-4 h-4" />
                ) : (
                  <ChevronDown strokeWidth={1.75} className="w-4 h-4" />
                )}
              </button>
            </div>

            {showHydrationSchedule && (
              <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pt-1">
                {hydrationSlots.map((slot, idx) => {
                  const done = hydrationToday.slots[idx];
                  return (
                    <button
                      key={slot.cupIndex}
                      type="button"
                      onClick={() => onToggleWaterSlot(idx)}
                      className={`min-h-[44px] rounded-xl border px-2.5 py-2 text-end text-xs transition-colors cursor-pointer ${
                        done
                          ? 'border-[var(--dr-success)]/35 bg-[var(--dr-success)]/10 text-[var(--dr-success)]'
                          : 'border-white/[0.07] bg-white/[0.02] text-zinc-300 hover:border-[var(--dr-aqua)]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-mono-tabular">
                        <span className="font-bold">
                          {done ? '✓ ' : ''}كوب {slot.cupIndex}
                        </span>
                        <span>{formatMinutes12h(slot.timeMinutes, language)}</span>
                      </div>
                      {slot.windowAr ? (
                        <div className="text-xs text-zinc-500 truncate mt-0.5">
                          {slot.windowAr}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}

            {showWaterChart && (
              <Suspense fallback={<ChartLoadingFallback />}>
                <HydrationWeeklyChart
                  hydrationHistory={hydrationHistory}
                  weatherInfo={weatherInfo}
                  cupSizeMl={cupSizeMl}
                />
              </Suspense>
            )}
          </section>
          </ErrorBoundary>
    </>
  );
});

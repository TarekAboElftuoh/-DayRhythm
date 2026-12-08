import React, { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, ChevronUp } from 'lucide-react';
import { ErrorBoundary } from '../ErrorBoundary';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, DailyRhythmPlan, HydrationDayLog, WeatherHydrationInfo } from '../../types/dayrhythm';
import { Celebrate } from '../ui/Celebrate';
import { HydrationHeader } from './hydration/HydrationHeader';
import { HydrationCupGrid } from './hydration/HydrationCupGrid';
import type { CupRules, NextCup } from './hydration/cupState';
import { HydrationHistory } from './hydration/HydrationHistory';

type HydrationSlotItem = DailyRhythmPlan['hydrationSlots'][number];

export interface HydrationCardProps extends CupRules {
  language: AppLanguage;
  hydrationToday: HydrationDayLog;
  hydrationHistory: HydrationDayLog[];
  onToggleWaterSlot: (index: number) => void;
  cupSizeMl: number;
  isFastingToday: boolean;
  hydrationSlots: HydrationSlotItem[];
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
  nextCup: NextCup;
}

export const HydrationCard = React.memo(function HydrationCard(props: HydrationCardProps) {
  const {
    language, hydrationToday, hydrationHistory, onToggleWaterSlot, cupSizeMl, isFastingToday,
    hydrationSlots, weatherInfo, waterRemindersEnabled, notificationPermission,
    onToggleWaterReminders, onRequestNotificationPermission, cardSurface, showHydrationSchedule,
    setShowHydrationSchedule, showWaterChart, setShowWaterChart, scheduledHydrationSlots,
    scheduledTargetCups, displayedCupsLogged, totalMl, targetMl, waterPct, nextCup,
    nowMinutes, lowEnergyActive, waterPaused,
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
    <ErrorBoundary sectionTitle="الماء والترطيب" compact>
      <section className={`relative rounded-2xl border p-3.5 sm:p-4 space-y-2.5 ${cardSurface}`}>
        <Celebrate active={celebrateWater} />
        <HydrationHeader
          language={language}
          isFastingToday={isFastingToday}
          cupsLogged={displayedCupsLogged}
          targetCups={scheduledTargetCups}
          totalMl={totalMl}
          targetMl={targetMl}
        />

        {weatherInfo && weatherInfo.heatBonusMl > 0 && (
          <div className="text-xs font-mono-tabular text-amber-300">
            {weatherInfo.icon} +{weatherInfo.heatBonusMl} مل إضافية لحرارة اليوم ({weatherInfo.maxTempC}°C)
          </div>
        )}

        <HydrationCupGrid
          language={language}
          slots={hydrationToday.slots}
          scheduledSlots={scheduledHydrationSlots}
          onToggleWaterSlot={onToggleWaterSlot}
          nowMinutes={nowMinutes}
          lowEnergyActive={lowEnergyActive}
          waterPaused={waterPaused}
        />

        {/* Clean Next-Cup Reminder Line */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.07] text-xs">
          <div className="flex items-center gap-1.5 text-zinc-300 min-w-0">
            <Bell strokeWidth={1.75}
              className={`w-4 h-4 shrink-0 ${
                waterRemindersEnabled
                  ? nextCup.kind === 'next' && nextCup.slot.kind === 'wake_electrolyte'
                    ? 'text-[#FBBF24]'
                    : 'text-[var(--dr-aqua)]'
                  : 'text-zinc-500'
              }`}
            />
            {nextCup.kind === 'next' ? (
              nextCup.slot.kind === 'wake_electrolyte' ? (
                <div className="min-w-0">
                  <div className="truncate font-mono-tabular">
                    <span className="text-[#FBBF24] font-semibold">⚡ كوب الاستيقاظ · إلكترولايت</span> ·{' '}
                    <strong className="text-[#FBBF24]">
                      {formatMinutes12h(nextCup.slot.timeMinutes, language)}
                    </strong>
                  </div>
                  {nextCup.slot.noteAr ? (
                    <div className="truncate text-[11px] text-zinc-400 mt-0.5">{nextCup.slot.noteAr}</div>
                  ) : null}
                </div>
              ) : (
                <span className="truncate font-mono-tabular">
                  كوب #{nextCup.slot.cupIndex} ·{' '}
                  <strong className="text-[var(--dr-aqua)]">
                    {formatMinutes12h(nextCup.slot.timeMinutes, language)}
                  </strong>
                </span>
              )
            ) : nextCup.kind === 'remaining' ? (
              <span className="truncate font-mono-tabular text-zinc-400">أكواب لم تُسجَّل: {nextCup.count}</span>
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
          </div>
        </div>

        <HydrationHistory
          language={language}
          hydrationHistory={hydrationHistory}
          weatherInfo={weatherInfo}
          cupSizeMl={cupSizeMl}
          showChart={showWaterChart}
          setShowChart={setShowWaterChart}
        />

        {/* Read-only cup times */}
        <div className="pt-1.5 border-t border-white/[0.06] text-xs">
          <button
            type="button"
            aria-expanded={showHydrationSchedule}
            onClick={() => setShowHydrationSchedule((v) => !v)}
            className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 text-zinc-400 hover:text-[var(--dr-aqua)] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span>مواعيد الأكواب</span>
            {showHydrationSchedule ? (
              <ChevronUp strokeWidth={1.75} className="w-4 h-4" />
            ) : (
              <ChevronDown strokeWidth={1.75} className="w-4 h-4" />
            )}
          </button>
        </div>

        {showHydrationSchedule && (
          <ul className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pt-1">
            {hydrationSlots.map((slot, idx) => {
              const done = hydrationToday.slots[idx];
              const isWake = slot.kind === 'wake_electrolyte';
              return (
                <li
                  key={slot.cupIndex}
                  className={`rounded-xl border px-2.5 py-2 text-end text-xs ${
                    done
                      ? isWake
                        ? 'border-[#FBBF24]/50 bg-[#FBBF24]/12 text-[#FBBF24]'
                        : 'border-[var(--dr-success)]/35 bg-[var(--dr-success)]/10 text-[var(--dr-success)]'
                      : isWake
                        ? 'border-[#FBBF24]/45 bg-[#FBBF24]/[0.06] text-amber-200'
                        : 'border-white/[0.07] bg-white/[0.02] text-zinc-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-mono-tabular">
                    <span className="font-bold truncate">
                      {done ? '✓ ' : ''}
                      {isWake ? '⚡ كوب الاستيقاظ · إلكترولايت' : `كوب ${slot.cupIndex}`}
                    </span>
                    <span className="shrink-0">{formatMinutes12h(slot.timeMinutes, language)}</span>
                  </div>
                  {slot.windowAr ? <div className="text-xs text-zinc-500 truncate mt-0.5">{slot.windowAr}</div> : null}
                  {isWake && slot.noteAr ? (
                    <div className="text-[11px] text-amber-300/80 truncate mt-0.5">{slot.noteAr}</div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </ErrorBoundary>
  );
});

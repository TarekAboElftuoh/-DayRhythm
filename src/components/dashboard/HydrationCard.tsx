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
import { GlassSwitch } from '../ui/GlassSwitch';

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
  const hasCups = scheduledHydrationSlots.length > 0 || hydrationToday.slots.some(Boolean);
  const prevWaterPctRef = useRef(waterPct);
  const [celebrateWater, setCelebrateWater] = useState(false);
  useEffect(() => {
    const prev = prevWaterPctRef.current;
    prevWaterPctRef.current = waterPct;
    setCelebrateWater(prev > 0 && prev < 100 && waterPct >= 100);
  }, [waterPct]);
  return (
    <ErrorBoundary sectionTitle="الماء والترطيب" compact>
      <section className={`relative rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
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
          <div className="text-xs font-mono-tabular text-[var(--text-muted)]">
            <bdi dir="ltr">+{weatherInfo.heatBonusMl}</bdi> مل إضافية بسبب الحرارة (<bdi dir="ltr">{weatherInfo.maxTempC}°C</bdi>)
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
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
          {hasCups && <div className="flex items-center gap-2 text-[var(--text-primary)] min-w-0">
            <Bell strokeWidth={1.75}
              className={`w-4 h-4 shrink-0 ${
                waterRemindersEnabled
                  ? 'text-[var(--dr-aqua)]'
                  : 'text-[var(--text-muted)]'
              }`}
            />
            {nextCup.kind === 'next' ? (
              nextCup.slot.kind === 'wake_electrolyte' ? (
                <div className="min-w-0">
                  <div className="truncate font-mono-tabular">
                    <span className="text-[var(--dr-aqua)] font-semibold">{nextCup.slot.silent ? 'كوب الإفطار' : 'كوب الاستيقاظ'} · أملاح</span> ·{' '}
                    <strong className="text-[var(--dr-aqua)]">
                      <bdi>{formatMinutes12h(nextCup.slot.timeMinutes, language)}</bdi>
                    </strong>
                  </div>
                  {nextCup.slot.noteAr ? (
                    <div className="truncate text-[11px] text-[var(--text-muted)] mt-1">{nextCup.slot.noteAr}</div>
                  ) : null}
                </div>
              ) : (
                <span className="truncate font-mono-tabular">
                  الكوب <bdi dir="ltr">{nextCup.slot.cupIndex}</bdi> ·{' '}
                  <strong className="text-[var(--dr-aqua)]">
                    <bdi>{formatMinutes12h(nextCup.slot.timeMinutes, language)}</bdi>
                  </strong>
                </span>
              )
            ) : nextCup.kind === 'remaining' ? (
              <span className="truncate font-mono-tabular text-[var(--text-muted)]">أكواب غير مسجلة <bdi dir="ltr">{nextCup.count}</bdi></span>
            ) : (
              <span className="text-[var(--dr-success)] font-semibold">حققت هدف اليوم</span>
            )}
          </div>}

          <div className="ms-auto flex items-center gap-2 shrink-0">
            <span id="hydration-reminders-label" className="sr-only">تذكيرات شرب الماء</span>
            <GlassSwitch
              ariaLabelledBy="hydration-reminders-label"
              checked={waterRemindersEnabled}
              onChange={onToggleWaterReminders}
            />
            {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void onRequestNotificationPermission()}
                className="min-h-[44px] px-3 sm:px-2 py-1 rounded-xl border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 text-xs font-medium text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/20 cursor-pointer"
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

        {hydrationSlots.length > 0 && <div className="pt-2 border-t border-[var(--border-subtle)] text-xs">
          <button
            type="button"
            aria-expanded={showHydrationSchedule}
            onClick={() => setShowHydrationSchedule((v) => !v)}
            className="min-h-[44px] min-w-[44px] text-[var(--text-muted)] hover:text-[var(--dr-aqua)] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span>مواعيد الأكواب</span>
            {showHydrationSchedule ? (
              <ChevronUp strokeWidth={1.75} className="w-4 h-4" />
            ) : (
              <ChevronDown strokeWidth={1.75} className="w-4 h-4" />
            )}
          </button>
        </div>}

        {showHydrationSchedule && hydrationSlots.length > 0 && (
          <ul className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto pt-1">
            {hydrationSlots.map((slot, idx) => {
              const done = hydrationToday.slots[idx];
              const isWake = slot.kind === 'wake_electrolyte';
              return (
                <li
                  key={slot.cupIndex}
                  className={`rounded-xl border px-2 py-2 text-start text-xs ${
                    done
                      ? 'border-[var(--dr-success)]/35 bg-[var(--dr-success)]/10 text-[var(--dr-success)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 font-mono-tabular">
                    <span className="font-semibold truncate">
                      {isWake ? (slot.silent ? 'أملاح الإفطار' : 'أملاح الاستيقاظ') : <>كوب <bdi dir="ltr">{slot.cupIndex}</bdi></>}
                      {done && <span className="sr-only"> · مسجّل</span>}
                    </span>
                    <bdi className="shrink-0">{formatMinutes12h(slot.timeMinutes, language)}</bdi>
                  </div>
                  {slot.windowAr ? <div className="text-xs text-[var(--text-muted)] truncate mt-1">{slot.windowAr}</div> : null}
                  {isWake && slot.noteAr ? (
                    <div className="text-[11px] text-[var(--text-muted)] truncate mt-1">{slot.noteAr}</div>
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

import React from 'react';
import { MoonStar, RotateCcw } from 'lucide-react';
import { formatEpochClock12h } from '../../engines/screenShieldEngine';
import { useScreenShield } from '../../hooks/useScreenShield';
import { haptic } from '../../services/hapticBridge';

const STAGE_LABEL_AR: Record<0 | 1 | 2 | 3, string> = {
  0: 'إعادة الضبط',
  1: 'تمهيد النوم',
  2: 'الدرع العميق',
  3: 'حظر الشاشة',
};

export const ScreenShieldPill: React.FC<{
  bedtimeMin: number;
  wakeMin: number;
  timeZone: string;
}> = ({ bedtimeMin, wakeMin, timeZone }) => {
  const { prefs, state, snoozeOneHour, clearSnooze } = useScreenShield({
    bedtimeMin,
    wakeMin,
    timeZone,
  });

  if (!prefs.enabled || !state.isShieldWindow) return null;

  if (state.isSnoozed) {
    const untilLabel = formatEpochClock12h(prefs.snoozeUntilEpochMs, timeZone);
    return (
      <div
        dir="rtl"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--dr-aqua)]/25 bg-[var(--dr-aqua)]/10 px-3 py-2 text-[13px]"
      >
        <div className="flex flex-wrap items-center gap-2 text-[var(--text-primary)]">
          <MoonStar strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
          <span>
            درع النوم متوقف حتى <bdi dir="ltr" className="font-mono-tabular text-[var(--dr-aqua)]">{untilLabel}</bdi>
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            haptic('tick');
            clearSnooze();
          }}
          className="min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors hover:bg-[var(--dr-aqua)]/25"
        >
          <RotateCcw strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          <span>استئناف الدرع</span>
        </button>
      </div>
    );
  }

  if (state.activeStage === 0 || !state.currentStagePayload) return null;

  const { stage, kelvin, brightnessPct } = state.currentStagePayload;
  const label = STAGE_LABEL_AR[stage];

  return (
    <div
      dir="rtl"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--dr-aqua)]/25 bg-[var(--dr-aqua)]/10 px-3 py-2 text-[13px]"
    >
      <div className="flex flex-wrap items-center gap-2 text-[var(--text-primary)]">
        <MoonStar strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
        <span className="font-semibold">درع النوم · {label}</span>
        <bdi dir="ltr" className="font-mono-tabular text-[var(--dr-aqua)]">
          {kelvin}K · {brightnessPct}%
        </bdi>
      </div>
      <button
        type="button"
        onClick={() => {
          haptic('tick');
          snoozeOneHour();
        }}
        className="min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold cursor-pointer transition-colors hover:border-[var(--dr-aqua)]/45 hover:text-[var(--dr-aqua)]"
      >
        تعليق لمدة ساعة
      </button>
    </div>
  );
};

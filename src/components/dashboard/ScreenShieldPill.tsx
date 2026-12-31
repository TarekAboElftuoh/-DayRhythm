import React from 'react';
import { MoonStar, RotateCcw } from 'lucide-react';
import { formatEpochClock12h } from '../../engines/screenShieldEngine';
import { useScreenShield } from '../../hooks/useScreenShield';
import { haptic } from '../../services/hapticBridge';
import { TimeText } from '../ui/TimeText';
import { useTr } from '../../engines/i18nLive';

const STAGE_LABEL: Record<0 | 1 | 2 | 3, readonly [string, string]> = {
  0: ['إعادة الضبط', 'Reset'],
  1: ['تمهيد النوم', 'Wind down'],
  2: ['الدرع العميق', 'Deep shield'],
  3: ['حظر الشاشة', 'Screen block'],
};

export const ScreenShieldPill: React.FC<{
  bedtimeMin: number;
  wakeMin: number;
  timeZone: string;
  nights?: ReadonlyArray<readonly [number, number]>;
}> = ({ bedtimeMin, wakeMin, timeZone, nights }) => {
  const tr = useTr();
  const { prefs, state, snoozeOneHour, clearSnooze } = useScreenShield({
    bedtimeMin,
    wakeMin,
    timeZone,
    nights,
  });

  if (!prefs.enabled || !state.isShieldWindow) return null;

  if (state.isSnoozed) {
    const untilLabel = formatEpochClock12h(prefs.snoozeUntilEpochMs, timeZone);
    return (
      <div
        dir={tr('rtl', 'ltr')}
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--dr-aqua)]/25 bg-[var(--dr-aqua)]/10 px-3 py-2 text-[13px]"
      >
        <div className="flex flex-wrap items-center gap-2 text-ink">
          <MoonStar strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
          <span>
            {tr('درع النوم متوقف حتى', 'Sleep shield paused until')} <TimeText className="font-mono-tabular text-[var(--dr-aqua)]" value={untilLabel} />
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            haptic('tick');
            clearSnooze();
          }}
          className="min-h-[44px] pointer-fine:sm:min-h-[36px] px-3 rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] font-semibold inline-flex items-center gap-2 dr-press cursor-pointer hover:bg-[var(--dr-aqua)]/25"
        >
          <RotateCcw strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          <span>{tr('استئناف الدرع', 'Resume shield')}</span>
        </button>
      </div>
    );
  }

  if (state.activeStage === 0 || !state.currentStagePayload) return null;

  const { stage, kelvin, brightnessPct } = state.currentStagePayload;
  const label = tr(...STAGE_LABEL[stage]);

  return (
    <div
      dir={tr('rtl', 'ltr')}
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--dr-aqua)]/25 bg-[var(--dr-aqua)]/10 px-3 py-2 text-[13px]"
    >
      <div className="flex flex-wrap items-center gap-2 text-ink">
        <MoonStar strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
        <span className="font-semibold">{tr('درع النوم', 'Sleep shield')} · {label}</span>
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
        className="min-h-[44px] pointer-fine:sm:min-h-[36px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-ink font-semibold dr-press cursor-pointer hover:border-[var(--dr-aqua)]/45 hover:text-[var(--dr-aqua)]"
      >
        {tr('تعليق لمدة ساعة', 'Pause for 1 hour')}
      </button>
    </div>
  );
};

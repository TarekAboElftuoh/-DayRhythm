import React from 'react';
import { RotateCcw, Shield } from 'lucide-react';
import { formatEpochClock12h } from '../../engines/screenShieldEngine';
import { useScreenShield } from '../../hooks/useScreenShield';
import { haptic } from '../../services/hapticBridge';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsCard } from './SettingsCard';

const STAGE_TITLE_AR: Record<0 | 1 | 2 | 3, string> = {
  1: 'المرحلة 1 (قبل النوم بـ 3 س)',
  2: 'المرحلة 2 (قبل النوم بـ 90 د)',
  3: 'المرحلة 3 (قبل النوم بـ 30 د)',
  0: 'إعادة الضبط (عند الاستيقاظ)',
};

/** Cross-platform Screen Shield schedule & toggle; device-specific controls live on PC / Phone tabs. */
export const ScreenShieldSettingsCard: React.FC<{
  bedtimeMin: number;
  wakeMin: number;
  timeZone: string;
}> = ({ bedtimeMin, wakeMin, timeZone }) => {
  const { prefs, payload, state, updatePrefs, clearSnooze } = useScreenShield({
    bedtimeMin,
    wakeMin,
    timeZone,
  });

  return (
    <SettingsCard title="درع الشاشة قبل النوم" Icon={Shield}>
      <div className="glass-card flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3">
        <div className="min-w-0 space-y-0.5">
          <span className="text-zinc-200 font-semibold block">تفعيل الدرع التلقائي</span>
          <span className="text-zinc-400 block">
            تدفئة الألوان وتخفيض السطوع تدريجياً على <bdi dir="ltr">AMOLED</bdi> وشاشة <bdi dir="ltr">OLED</bdi>
          </span>
        </div>
        <GlassSwitch
          checked={prefs.enabled}
          ariaLabel="تفعيل درع الشاشة قبل النوم"
          onChange={(checked) => {
            haptic('tick');
            updatePrefs({ enabled: checked });
          }}
        />
      </div>

      {prefs.enabled && (
        <>
          <div className="glass-card rounded-xl border px-3.5 py-3 space-y-2">
            {payload.stages.map((s) => (
              <div key={s.stage} className="flex items-center justify-between gap-2 text-zinc-300">
                <span className="truncate">{STAGE_TITLE_AR[s.stage]}</span>
                <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                  <bdi dir="ltr" className="text-[var(--dr-aqua)]">
                    {s.kelvin}K · {s.brightnessPct}%
                  </bdi>
                  <bdi dir="ltr" className="text-zinc-400">
                    {formatEpochClock12h(s.startEpochMs, timeZone)}
                  </bdi>
                </div>
              </div>
            ))}
          </div>

          {state.isSnoozed && (
            <button
              type="button"
              onClick={() => {
                haptic('tick');
                clearSnooze();
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors hover:bg-[var(--dr-aqua)]/25"
            >
              <RotateCcw strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              <span>
                إلغاء التجاوز المؤقت (حتى <bdi dir="ltr">{formatEpochClock12h(prefs.snoozeUntilEpochMs, timeZone)}</bdi>)
              </span>
            </button>
          )}
        </>
      )}
    </SettingsCard>
  );
};

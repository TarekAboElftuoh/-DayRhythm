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
      <label
        htmlFor="screen-shield-enabled-switch"
        className="glass-card flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-3 text-start cursor-pointer"
      >
        <div className="min-w-0 space-y-1">
          <span id="screen-shield-enabled-label" className="text-[var(--text-primary)] font-semibold block">
            تفعيل الدرع التلقائي
          </span>
          <span className="text-[var(--text-muted)] block leading-relaxed">
            تدفئة الألوان وخفض السطوع تدريجياً قبل النوم
          </span>
        </div>
        <GlassSwitch
          id="screen-shield-enabled-switch"
          checked={prefs.enabled}
          ariaLabelledBy="screen-shield-enabled-label"
          onChange={(checked) => {
            haptic('tick');
            updatePrefs({ enabled: checked });
          }}
        />
      </label>

      {prefs.enabled && (
        <>
          <div className="glass-card rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-3 space-y-2 text-start">
            {payload.stages.map((s) => (
              <div key={s.stage} className="flex items-center justify-between gap-2 text-[var(--text-primary)]">
                <span className="truncate">{STAGE_TITLE_AR[s.stage]}</span>
                <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                  <bdi dir="ltr" className="text-[var(--dr-aqua)]">
                    {s.kelvin}K · {s.brightnessPct}%
                  </bdi>
                  <bdi className="text-[var(--text-muted)]">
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
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors hover:bg-[var(--dr-aqua)]/25"
            >
              <RotateCcw strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              <span>
                إلغاء التجاوز المؤقت (حتى <bdi>{formatEpochClock12h(prefs.snoozeUntilEpochMs, timeZone)}</bdi>)
              </span>
            </button>
          )}
        </>
      )}
    </SettingsCard>
  );
};

import React from 'react';
import { RotateCcw } from 'lucide-react';
import { formatEpochClock12h } from '../../engines/screenShieldEngine';
import { useScreenShield } from '../../hooks/useScreenShield';
import { haptic } from '../../services/hapticBridge';
import { Reveal } from '../ui/Reveal';
import { GlassSwitch } from '../ui/GlassSwitch';
import { DeviceSettingsLink } from './DeviceSettingsLink';
import { SettingsCard, settingsRow } from './SettingsCard';
import { TimeText } from '../ui/TimeText';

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
  /** Opens the phone / Windows page, which holds this device's own shield options. */
  onOpenDeviceTab: () => void;
}> = ({ bedtimeMin, wakeMin, timeZone, onOpenDeviceTab }) => {
  const { prefs, payload, state, updatePrefs, clearSnooze } = useScreenShield({
    bedtimeMin,
    wakeMin,
    timeZone,
  });

  return (
    <SettingsCard title="درع الشاشة قبل النوم" topic="shield">
      <label
        htmlFor="screen-shield-enabled-switch"
        className={`${settingsRow} border-b-0 text-start cursor-pointer`}
      >
        <div className="min-w-0 space-y-1">
          <span id="screen-shield-enabled-label" className="text-ink dr-phone-body font-semibold block">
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

      <Reveal show={prefs.enabled} className="mb-0">
        <div className="space-y-3 pb-3">
          <div className="space-y-2 py-1 text-start">
            {payload.stages.map((s) => (
              <div key={s.stage} className="flex items-center justify-between gap-2 text-ink">
                <span className="truncate">{STAGE_TITLE_AR[s.stage]}</span>
                <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                  <bdi dir="ltr" className="text-[var(--dr-aqua)]">
                    {s.kelvin}K · {s.brightnessPct}%
                  </bdi>
                  <TimeText className="text-[var(--text-muted)]" value={formatEpochClock12h(s.startEpochMs, timeZone)} />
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
              className="dr-press w-full min-h-[44px] px-3 rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)] dr-phone-meta font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors hover:bg-[var(--dr-aqua)]/25"
            >
              <RotateCcw strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              <span>
                إلغاء التجاوز المؤقت (حتى <TimeText value={formatEpochClock12h(prefs.snoozeUntilEpochMs, timeZone)} />)
              </span>
            </button>
          )}
        </div>
      </Reveal>
      <DeviceSettingsLink label="خيارات الدرع على هذا الجهاز" onOpen={onOpenDeviceTab} />
    </SettingsCard>
  );
};

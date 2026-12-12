import React from 'react';
import { Monitor, RotateCcw, Shield } from 'lucide-react';
import { formatEpochClock12h } from '../../engines/screenShieldEngine';
import { useScreenShield } from '../../hooks/useScreenShield';
import { haptic } from '../../services/hapticBridge';
import { getAndroidBridge } from '../../services/nativeBridgeTypes';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsCard } from './SettingsCard';
import { ShieldCapabilityStatus } from './ShieldCapabilityStatus';

interface ScreenShieldNativeStatus {
  hasSecureSettings: boolean;
  hasWriteSettings: boolean;
}

function readNativeScreenShieldStatus(): ScreenShieldNativeStatus | null {
  try {
    const raw = getAndroidBridge()?.getScreenShieldStatus?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ScreenShieldNativeStatus>;
    return {
      hasSecureSettings: parsed.hasSecureSettings === true,
      hasWriteSettings: parsed.hasWriteSettings === true,
    };
  } catch {
    return null;
  }
}

const STAGE_TITLE_AR: Record<0 | 1 | 2 | 3, string> = {
  1: 'المرحلة 1 (قبل النوم بـ 3 س)',
  2: 'المرحلة 2 (قبل النوم بـ 90 د)',
  3: 'المرحلة 3 (قبل النوم بـ 30 د)',
  0: 'إعادة الضبط (عند الاستيقاظ)',
};

export const ScreenShieldSettingsCard: React.FC<{
  bedtimeMin: number;
  wakeMin: number;
  timeZone: string;
  canRequestStatus?: boolean;
}> = ({ bedtimeMin, wakeMin, timeZone, canRequestStatus = false }) => {
  const { prefs, payload, state, updatePrefs, clearSnooze } = useScreenShield({
    bedtimeMin,
    wakeMin,
    timeZone,
  });
  const nativeStatus = React.useMemo(() => readNativeScreenShieldStatus(), []);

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

      <ShieldCapabilityStatus payload={payload} canRequest={canRequestStatus} />

      {prefs.enabled && (
        <>
          <div className="glass-card flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <Monitor strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
              <div className="min-w-0">
                <span className="text-zinc-200 font-semibold block">تدرّج رمادي لشاشة الكمبيوتر</span>
                <span className="text-zinc-400 block">يُطبَّق في المرحلتين 2 و3 على ويندوز</span>
              </div>
            </div>
            <GlassSwitch
              checked={prefs.pcGrayscale}
              ariaLabel="تدرج رمادي لشاشة الكمبيوتر"
              onChange={(checked) => {
                haptic('tick');
                updatePrefs({ pcGrayscale: checked });
              }}
            />
          </div>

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

          {nativeStatus && (
            <div className="glass-card rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-semibold ${
                  nativeStatus.hasSecureSettings
                    ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
                    : 'border-zinc-700 bg-zinc-900/70 text-zinc-400'
                }`}
              >
                <bdi dir="ltr">WRITE_SECURE_SETTINGS</bdi>
                <span>{nativeStatus.hasSecureSettings ? '✓' : '✕'}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-semibold ${
                  nativeStatus.hasWriteSettings
                    ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
                    : 'border-zinc-700 bg-zinc-900/70 text-zinc-400'
                }`}
              >
                <span>تعديل السطوع</span>
                <span>{nativeStatus.hasWriteSettings ? '✓' : '✕'}</span>
              </span>
            </div>
          )}

          {!nativeStatus?.hasSecureSettings && (
            <details className="glass-card rounded-xl border px-3.5 py-3">
              <summary className="cursor-pointer list-none text-zinc-400 font-semibold select-none">
                صلاحية <bdi dir="ltr">ADB</bdi> لأندرويد (مرة واحدة) ▾
              </summary>
              <p className="mt-2 text-zinc-400 leading-relaxed">
                للسماح بتعديل حرارة الألوان والسطوع تلقائياً على الهاتف، شغّل الأمر التالي عبر <bdi dir="ltr">ADB</bdi>:
              </p>
              <code className="mt-1.5 block rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 text-[11px] text-[var(--dr-aqua)] overflow-x-auto">
                <bdi dir="ltr">adb shell pm grant com.dayrhythm.app android.permission.WRITE_SECURE_SETTINGS</bdi>
              </code>
            </details>
          )}
        </>
      )}
    </SettingsCard>
  );
};

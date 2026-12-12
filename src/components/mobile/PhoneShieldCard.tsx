import React from 'react';
import { Shield } from 'lucide-react';
import { useScreenShield } from '../../hooks/useScreenShield';
import { getAndroidBridge } from '../../services/nativeBridgeTypes';
import { ShieldCapabilityStatus } from '../lifeProfile/ShieldCapabilityStatus';
import { SettingsGroup } from '../ui/SettingsGroup';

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

interface PhoneShieldCardProps {
  bedtimeMin: number;
  wakeMin: number;
  timeZone: string;
  nowTickMin: number;
}

/** Android-only Screen Shield permissions, capability report, and ADB grant command. */
export const PhoneShieldCard: React.FC<PhoneShieldCardProps> = ({
  bedtimeMin,
  wakeMin,
  timeZone,
  nowTickMin,
}) => {
  const { payload } = useScreenShield({ bedtimeMin, wakeMin, timeZone, nowTickMin });
  const nativeStatus = React.useMemo(() => readNativeScreenShieldStatus(), []);

  return (
    <SettingsGroup title="درع الشاشة على الهاتف" Icon={Shield}>
      <div className="space-y-3 py-3 text-xs">
        <ShieldCapabilityStatus payload={payload} canRequest={false} />

        {nativeStatus && (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold ${
                nativeStatus.hasSecureSettings
                  ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
                  : 'border-[var(--border-locked)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              <bdi dir="ltr">WRITE_SECURE_SETTINGS</bdi>
              <span>{nativeStatus.hasSecureSettings ? '✓' : '✕'}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold ${
                nativeStatus.hasWriteSettings
                  ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
                  : 'border-[var(--border-locked)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              <span>تعديل السطوع</span>
              <span>{nativeStatus.hasWriteSettings ? '✓' : '✕'}</span>
            </span>
          </div>
        )}

        {!nativeStatus?.hasSecureSettings && (
          <details className="rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] px-3.5 py-3">
            <summary className="cursor-pointer list-none text-[var(--text-muted)] font-semibold select-none">
              صلاحية <bdi dir="ltr">ADB</bdi> لأندرويد (مرة واحدة) ▾
            </summary>
            <p className="mt-2 text-[var(--text-muted)] leading-relaxed">
              للسماح بتعديل حرارة الألوان والسطوع تلقائياً على الهاتف، شغّل الأمر التالي عبر <bdi dir="ltr">ADB</bdi>:
            </p>
            <code className="mt-1.5 block rounded-lg border border-[var(--border-locked)] bg-black/50 px-2.5 py-2 text-[11px] text-[var(--dr-aqua)] overflow-x-auto">
              <bdi dir="ltr">adb shell pm grant app.dayrhythm.mobile android.permission.WRITE_SECURE_SETTINGS</bdi>
            </code>
          </details>
        )}
      </div>
    </SettingsGroup>
  );
};

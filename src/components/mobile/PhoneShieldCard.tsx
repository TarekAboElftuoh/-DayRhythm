import React from 'react';
import { Check, ChevronDown, Shield, X } from 'lucide-react';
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
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1 font-semibold ${
                nativeStatus.hasSecureSettings
                  ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
                  : 'border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              <bdi dir="ltr">WRITE_SECURE_SETTINGS</bdi>
              {nativeStatus.hasSecureSettings ? (
                <Check strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <X strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1 font-semibold ${
                nativeStatus.hasWriteSettings
                  ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
                  : 'border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              <span>تعديل السطوع</span>
              {nativeStatus.hasWriteSettings ? (
                <Check strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <X strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
            </span>
          </div>
        )}

        {!nativeStatus?.hasSecureSettings && (
          <details className="group rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2">
            <summary className="min-h-[44px] flex items-center justify-between gap-2 cursor-pointer list-none text-[var(--text-muted)] font-semibold select-none">
              <span>
                صلاحية <bdi dir="ltr">ADB</bdi> لأندرويد (مرة واحدة)
              </span>
              <ChevronDown strokeWidth={1.75} className="w-4 h-4 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="mt-2 text-[var(--text-muted)] leading-relaxed">
              لتعديل حرارة الألوان والسطوع تلقائياً، نفّذ الأمر عبر <bdi dir="ltr">ADB</bdi>
            </p>
            <code className="mt-2 block rounded-lg border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black/50 [html.theme-sun_&]:bg-[var(--sun-input-bg)] px-3 py-2 text-[11px] text-[var(--dr-aqua)] overflow-x-auto">
              <bdi dir="ltr">adb shell pm grant app.dayrhythm.mobile android.permission.WRITE_SECURE_SETTINGS</bdi>
            </code>
          </details>
        )}
      </div>
    </SettingsGroup>
  );
};

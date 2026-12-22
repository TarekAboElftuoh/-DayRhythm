import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, Shield, X } from 'lucide-react';
import { useScreenShield } from '../../hooks/useScreenShield';
import { getAndroidBridge } from '../../services/nativeBridgeTypes';
import { methodLabel, readAndroidShieldReport, stageLabel } from '../lifeProfile/shieldCapability';
import { SettingsGroup } from '../ui/SettingsGroup';

const ADB_GRANT_CMD = 'adb shell pm grant app.dayrhythm.mobile android.permission.WRITE_SECURE_SETTINGS';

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

const PermState: React.FC<{ label: React.ReactNode; ok: boolean }> = ({ label, ok }) => (
  <span
    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
      ok
        ? 'border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
        : 'border-hairline bg-[var(--bg-surface)] text-[var(--text-muted)]'
    }`}
  >
    <span>{label}</span>
    {ok ? (
      <Check strokeWidth={2} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    ) : (
      <X strokeWidth={2} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    )}
  </span>
);

interface PhoneShieldCardProps {
  bedtimeMin: number;
  wakeMin: number;
  timeZone: string;
  nowTickMin: number;
}

/** Android-only compact Screen Shield status, capability disclosure, and read-only ADB command. */
export const PhoneShieldCard: React.FC<PhoneShieldCardProps> = ({
  bedtimeMin,
  wakeMin,
  timeZone,
  nowTickMin,
}) => {
  useScreenShield({ bedtimeMin, wakeMin, timeZone, nowTickMin });
  const [nativeStatus] = useState(() => readNativeScreenShieldStatus());
  const [androidReport] = useState(() => readAndroidShieldReport(getAndroidBridge()));
  const [capsOpen, setCapsOpen] = useState(false);
  const [adbOpen, setAdbOpen] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const handleCopyAdb = async () => {
    try {
      await navigator.clipboard.writeText(ADB_GRANT_CMD);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopyState('idle'), 2200);
  };

  const cap = androidReport?.capability ?? null;
  const statusText = stageLabel(androidReport?.activeStage ?? null);
  const brightnessText = cap ? methodLabel(cap.brightnessMethod) : 'غير متاح';

  return (
    <SettingsGroup title="درع الشاشة على الهاتف" Icon={Shield}>
      <div className="py-2.5 space-y-2.5 text-xs">
        {androidReport && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[var(--text-muted)]">
              الحالة: <strong className="text-ink font-semibold">{statusText}</strong>
            </span>
            <span className="text-[var(--text-muted)]">
              السطوع: <strong className="text-ink font-semibold">{brightnessText}</strong>
            </span>
          </div>
        )}

        {nativeStatus && (
          <div className="flex flex-wrap items-center gap-1.5">
            <PermState label={<bdi dir="ltr">WRITE_SECURE_SETTINGS</bdi>} ok={nativeStatus.hasSecureSettings} />
            <PermState label="تعديل السطوع" ok={nativeStatus.hasWriteSettings} />
          </div>
        )}

        {cap && (
          <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] px-3">
            <button
              type="button"
              onClick={() => setCapsOpen((v) => !v)}
              aria-expanded={capsOpen}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-[var(--text-muted)]"
            >
              <span>تفاصيل القدرة</span>
              <ChevronDown
                strokeWidth={1.75}
                className={`h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${capsOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            <div
              className={`grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none ${
                capsOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <div className="space-y-1.5 border-t border-hairline py-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-muted)]">تجاوز <bdi dir="ltr">HDR</bdi></span>
                    <span className="font-semibold text-ink">{cap.hdrBypassSupported ? 'متاح' : 'غير متاح'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-muted)]">التكيّف مع الغرفة المظلمة</span>
                    <span className="font-semibold text-ink">{cap.darkRoomAdaptive ? 'متاح' : 'غير متاح'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {!nativeStatus?.hasSecureSettings && (
          <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] px-3">
            <button
              type="button"
              onClick={() => setAdbOpen((v) => !v)}
              aria-expanded={adbOpen}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-[var(--text-muted)]"
            >
              <span>صلاحية <bdi dir="ltr">ADB</bdi> (مرة واحدة)</span>
              <ChevronDown
                strokeWidth={1.75}
                className={`h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${adbOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            <div
              className={`grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none ${
                adbOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <div className="space-y-2 border-t border-hairline py-2.5">
                  <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    لتعديل الحرارة والسطوع تلقائياً، انسخ الأمر ونفّذه عبر <bdi dir="ltr">ADB</bdi>:
                  </p>
                  <div dir="ltr" className="flex items-center gap-2 rounded-lg border border-hairline bg-well/50 sun:bg-well py-1.5 ps-2.5 pe-1.5">
                    <code
                      aria-readonly="true"
                      className="min-w-0 flex-1 select-none break-all font-mono text-[11px] leading-snug text-[var(--dr-aqua)]"
                    >
                      <bdi dir="ltr">{ADB_GRANT_CMD}</bdi>
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyAdb()}
                      aria-label={
                        copyState === 'copied'
                          ? 'تم نسخ أمر ADB'
                          : copyState === 'error'
                            ? 'تعذر نسخ أمر ADB'
                            : 'نسخ أمر ADB'
                      }
                      className="dr-press flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-lg border border-hairline bg-[var(--bg-surface)] text-ink transition-colors duration-150 hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)]"
                    >
                      {copyState === 'copied' ? (
                        <Check strokeWidth={2} className="h-4 w-4 text-[var(--dr-aqua)]" aria-hidden="true" />
                      ) : (
                        <Copy strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <p
                    role="status"
                    aria-live="polite"
                    className={`min-h-[16px] text-[11px] font-medium transition-opacity duration-200 motion-reduce:transition-none ${
                      copyState === 'idle'
                        ? 'opacity-0'
                        : copyState === 'copied'
                          ? 'text-[var(--dr-aqua)] opacity-100'
                          : 'text-[var(--dr-danger)] opacity-100'
                    }`}
                  >
                    {copyState === 'copied'
                      ? 'تم نسخ الأمر'
                      : copyState === 'error'
                        ? 'تعذر النسخ — حاول مجدداً'
                        : ''}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </SettingsGroup>
  );
};

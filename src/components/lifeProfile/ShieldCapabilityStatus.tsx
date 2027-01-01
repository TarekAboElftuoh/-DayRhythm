import React, { useEffect, useState } from 'react';
import { lastScreenShieldPayload } from '../../app/useScreenShieldSyncEffect';
import { getAndroidBridge, getWindowsWebView, type WindowsScreenShieldStatus } from '../../services/nativeBridgeTypes';
import { methodLabel, parseWindowsShieldStatus, readAndroidShieldReport, stageLabel } from './shieldCapability';

const Row: React.FC<{ label: React.ReactNode; value: string }> = ({ label, value }) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-zinc-400 sun:text-[var(--text-muted)]">{label}</span>
    <span className="text-zinc-200 sun:text-ink dr-phone-meta font-semibold">{value}</span>
  </div>
);
const HDR_LABEL = <>تجاوز <bdi dir="ltr">HDR</bdi></>;
const yesNo = (v: boolean) => (v ? 'متاح' : 'غير متاح');

export const ShieldCapabilityStatus: React.FC<{
  /** True while the Settings draft equals the saved profile, so asking for a fresh report is safe. */
  canRequest: boolean;
}> = ({ canRequest }) => {
  const [android] = useState(() => readAndroidShieldReport(getAndroidBridge()));
  const [windows, setWindows] = useState<WindowsScreenShieldStatus | null>(null);
  const hasWindows = Boolean(getWindowsWebView()?.postMessage);

  useEffect(() => {
    const host = getWindowsWebView();
    const onMessage = (ev: { data: unknown }) => {
      const next = parseWindowsShieldStatus(ev.data);
      if (next) setWindows(next);
    };
    host?.addEventListener?.('message', onMessage);
    // The host reports on page load and on change only; a re-sync makes it report again.
    const schedule = lastScreenShieldPayload();
    if (canRequest && schedule) host?.postMessage?.(JSON.stringify({ type: 'screenShieldSync', payload: schedule }));
    return () => host?.removeEventListener?.('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!android && !hasWindows) return null;
  const cap = android?.capability;

  return (
    <div className="glass-card rounded-xl border px-3.5 py-3 space-y-2">
      <span className="text-zinc-200 sun:text-ink dr-phone-meta font-semibold block">قدرة الدرع على هذا الجهاز</span>
      {hasWindows ? (
        windows ? (
          <>
            <Row label={HDR_LABEL} value={windows.hdrBypassed ? 'مفعّل' : 'غير مطلوب'} />
            <Row label="طريقة السطوع" value={methodLabel(windows.brightnessMethod)} />
            <Row label="المرحلة النشطة" value={stageLabel(windows.activeStage)} />
          </>
        ) : (
          <p role="status" className="text-zinc-400 sun:text-[var(--text-muted)]">بانتظار تقرير ويندوز</p>
        )
      ) : (
        <>
          <Row label="طريقة السطوع" value={cap ? methodLabel(cap.brightnessMethod) : 'غير متاح في هذه النسخة'} />
          {cap && <Row label={HDR_LABEL} value={yesNo(cap.hdrBypassSupported)} />}
          {cap && <Row label="التكيّف مع الغرفة المظلمة" value={yesNo(cap.darkRoomAdaptive)} />}
          <Row label="المرحلة النشطة" value={stageLabel(android?.activeStage ?? null)} />
        </>
      )}
    </div>
  );
};

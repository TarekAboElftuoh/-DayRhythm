import React, { useEffect, useRef, useState } from 'react';
import { Droplets, Pill } from 'lucide-react';
import { AlertCard, type AlertCardAction } from '../components/AlertCard';
import { FluentEmoji } from '../components/FluentEmoji';
import { getWindowsWebView, type NativeMedicationSafetyFields } from '../services/nativeBridgeTypes';

/**
 * Full-screen alert shown on the secondary monitor by SecondaryScreenAlertForm.cs.
 * Same design language as the app (AMOLED black, aqua accent, Cairo + JetBrains Mono), but big
 * and pulsing so it can't be missed from across the room. Actions are posted back to the host.
 */

export interface AlertPayload {
  occurrenceKey?: string;
  emoji: string;
  title: string;
  description: string;
  sourceLabel: string;
  time12h: string;
  isHydration: boolean;
  isMedication: boolean;
  medicationId: string;
  earliestSafeDoseAtMs?: NativeMedicationSafetyFields['earliestSafeDoseAtMs'] | null;
  isContinuous: boolean;
  snoozeMinutes: number;
}

const MAX_JS_EPOCH_MS = 8_640_000_000_000_000;

export function formatEarliestSafeDose12h(ts: unknown, isMedication: boolean): string | null {
  if (!isMedication || typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0 || ts > MAX_JS_EPOCH_MS) {
    return null;
  }
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return null;
  const hours24 = date.getHours();
  const minutes = date.getMinutes();
  const period = hours24 >= 12 ? 'م' : 'ص';
  const hours12 = hours24 % 12 || 12;
  return `${String(hours12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;
}

const EMPTY: AlertPayload = {
  emoji: '🔔',
  title: '',
  description: '',
  sourceLabel: 'إيقاع اليوم',
  time12h: '',
  isHydration: false,
  isMedication: false,
  medicationId: '',
  isContinuous: false,
  snoozeMinutes: 5,
};

const post = (msg: Record<string, unknown>) => {
  try {
    getWindowsWebView()?.postMessage?.(JSON.stringify(msg));
  } catch {
    // preview outside WebView2
  }
};

export const SecondaryScreenAlert: React.FC<{ initialAlert?: Partial<AlertPayload> }> = ({ initialAlert }) => {
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const [alert, setAlert] = useState<AlertPayload>(() =>
    initialAlert
      ? { ...EMPTY, ...initialAlert }
      : new URLSearchParams(search).get('demo') === '1'
        ? { ...EMPTY, emoji: '🕌', title: 'صلاة العصر', sourceLabel: 'مواقيت الصلاة · حان وقت الأذان', time12h: '02:30 م' }
        : EMPTY
  );
  // Hide the card until real data arrives (no flash of the EMPTY placeholder).
  const [ready, setReady] = useState(
    () => Boolean(initialAlert) || !getWindowsWebView() || new URLSearchParams(search).get('demo') === '1'
  );
  const compact = new URLSearchParams(search).get('compact') === '1';
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const cardRef = useRef<HTMLDivElement>(null);

  // Corner card: the host window follows the card's height (CSS px), so a short alert has no empty black.
  useEffect(() => {
    const el = cardRef.current;
    if (!compact || !ready || !el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const heightCssPx = el.getBoundingClientRect().height;
      post({ type: 'alert-size', heightCssPx, height: Math.ceil(heightCssPx * window.devicePixelRatio) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [compact, ready]);

  useEffect(() => {
    const b = getWindowsWebView();
    if (!b) return;
    const onMsg = (e: { data: unknown }) => {
      const d = e.data as { type?: string; alert?: Partial<AlertPayload> } | null;
      if (d?.type === 'alert-state' && d.alert) {
        setAlert({ ...EMPTY, ...d.alert });
        setReady(true);
      }
    };
    b.addEventListener?.('message', onMsg);
    // The host's own post can land before this listener exists; ask for the data now that it does.
    post({ type: 'alert-ready' });
    return () => b.removeEventListener?.('message', onMsg);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  const elapsedText = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
  const isMed = alert.isMedication && Boolean(alert.medicationId);
  const earliestSafeDoseText = formatEarliestSafeDose12h(alert.earliestSafeDoseAtMs, isMed);
  const earliestSafeDoseNode = earliestSafeDoseText ? (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-300">
      <span>أقرب وقت آمن للجرعة التالية:</span>
      <bdi dir="ltr" className="font-digits text-[#7FFFD4]">
        {earliestSafeDoseText}
      </bdi>
    </div>
  ) : null;
  // Single "تم" for every kind: the host completes water / med / habit with the exact occurrenceKey, then dismisses.
  const doneLabel = alert.isHydration ? 'شربت كوب ماء' : isMed ? 'أخذت الجرعة' : 'تم';
  const stopOnly: AlertCardAction[] =
    alert.isHydration || isMed
      ? [{
          key: 'stop',
          label: 'إيقاف التنبيه فقط',
          icon: alert.isHydration ? <Droplets strokeWidth={1.75} className="h-5 w-5" /> : <Pill strokeWidth={1.75} className="h-5 w-5" />,
          className: 'border border-white/15 bg-white/[0.04] text-zinc-300',
          onClick: () => post({ type: 'alert-dismiss', occurrenceKey: alert.occurrenceKey || '' }),
        }]
      : [];

  return (
    <div
      className={`fixed inset-0 ${compact ? 'overflow-y-auto' : 'flex items-center justify-center bg-black p-8'}`}
      style={{ background: '#000000' }}
      dir="rtl"
    >
      <div
        ref={cardRef}
        className={`w-full transition-opacity duration-300 ${compact ? '' : 'max-h-full max-w-3xl overflow-y-auto'}`}
        style={{ opacity: ready ? 1 : 0, visibility: ready ? 'visible' : 'hidden' }}
      >
        <AlertCard
          size={compact ? 'compact' : 'large'}
          data={{
            emoji: alert.emoji,
            title: alert.title,
            description: alert.description,
            sourceLabel: alert.sourceLabel,
            time12h: alert.time12h,
            isWater: alert.isHydration,
            isMedication: isMed,
            isContinuous: alert.isContinuous,
          }}
          renderEmoji={(emoji, size) => <FluentEmoji emoji={emoji} size={size} />}
          doneLabel={doneLabel}
          snoozeMinutes={alert.snoozeMinutes || 5}
          // The corner card's X already stops the alert.
          confirmActions={compact ? [] : stopOnly}
          onDone={() => post({ type: 'alert-primary', occurrenceKey: alert.occurrenceKey || '' })}
          onSnooze={(m) => post({ type: 'alert-snooze', minutes: m, occurrenceKey: alert.occurrenceKey || '' })}
          onClose={compact ? () => post({ type: 'alert-dismiss', occurrenceKey: alert.occurrenceKey || '' }) : undefined}
          footer={
            earliestSafeDoseNode || !compact ? (
              <div className="flex flex-col items-center gap-2">
                {earliestSafeDoseNode}
                {!compact && (
                  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                    <span>بدأ من <span className="font-digits text-zinc-200">{elapsedText}</span></span>
                    <span aria-hidden="true">·</span>
                    <span>إيقافه هنا يُغلق تنبيه الهاتف فوراً</span>
                  </div>
                )}
              </div>
            ) : undefined
          }
        />
      </div>
    </div>
  );
};

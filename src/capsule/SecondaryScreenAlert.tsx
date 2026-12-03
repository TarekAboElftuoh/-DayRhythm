import React, { useEffect, useRef, useState } from 'react';
import { Droplets, Pill } from 'lucide-react';
import { AlertCard, type AlertCardAction } from '../components/AlertCard';
import { FluentEmoji } from '../components/FluentEmoji';

/**
 * Full-screen alert shown on the secondary monitor by SecondaryScreenAlertForm.cs.
 * Same design language as the app (AMOLED black, aqua accent, Cairo + JetBrains Mono), but big
 * and pulsing so it can't be missed from across the room. Actions are posted back to the host.
 */

interface AlertPayload {
  occurrenceKey?: string;
  emoji: string;
  title: string;
  description: string;
  sourceLabel: string;
  time12h: string;
  isHydration: boolean;
  isMedication: boolean;
  medicationId: string;
  isContinuous: boolean;
  snoozeMinutes: number;
  /** Sun-habit fusion (optional): when habitId is set the diagonal two-triangle card is shown. */
  secondaryEmoji?: string;
  primaryColorHex?: string;
  secondaryColorHex?: string;
  fusedDescriptionAr?: string;
  habitId?: string;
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

type Bridge = {
  postMessage: (m: string) => void;
  addEventListener: (t: 'message', cb: (e: { data: unknown }) => void) => void;
  removeEventListener: (t: 'message', cb: (e: { data: unknown }) => void) => void;
};

const bridge = () => (window as Window & { chrome?: { webview?: Bridge } }).chrome?.webview;
const post = (msg: Record<string, unknown>) => {
  try {
    bridge()?.postMessage(JSON.stringify(msg));
  } catch {
    // preview outside WebView2
  }
};

export const SecondaryScreenAlert: React.FC = () => {
  const [alert, setAlert] = useState<AlertPayload>(() =>
    new URLSearchParams(window.location.search).get('demo') === '1'
      ? { ...EMPTY, emoji: '🕌', title: 'صلاة العصر', sourceLabel: 'مواقيت الصلاة · حان وقت الأذان', time12h: '02:30 م' }
      : EMPTY
  );
  // Hide the card until real data arrives (no flash of the EMPTY placeholder).
  const [ready, setReady] = useState(
    () => !bridge() || new URLSearchParams(window.location.search).get('demo') === '1'
  );
  const compact = new URLSearchParams(window.location.search).get('compact') === '1';
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const cardRef = useRef<HTMLDivElement>(null);

  // Corner card: the host window follows the card's height (physical px), so a short alert has no empty black.
  useEffect(() => {
    const el = cardRef.current;
    if (!compact || !ready || !el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      post({ type: 'alert-size', height: Math.ceil(el.getBoundingClientRect().height * window.devicePixelRatio) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [compact, ready]);

  useEffect(() => {
    const b = bridge();
    if (!b) return;
    const onMsg = (e: { data: unknown }) => {
      const d = e.data as { type?: string; alert?: Partial<AlertPayload> } | null;
      if (d?.type === 'alert-state' && d.alert) {
        setAlert((prev) => ({ ...prev, ...d.alert }));
        setReady(true);
      }
    };
    b.addEventListener('message', onMsg);
    // The host's own post can land before this listener exists; ask for the data now that it does.
    post({ type: 'alert-ready' });
    return () => b.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  const elapsedText = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
  const isMed = alert.isMedication && Boolean(alert.medicationId);
  const fused = Boolean(alert.habitId && alert.secondaryEmoji);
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
            fusion: fused
              ? {
                  secondaryEmoji: alert.secondaryEmoji as string,
                  primaryColorHex: alert.primaryColorHex || '#38BDF8',
                  secondaryColorHex: alert.secondaryColorHex || '#F59E0B',
                  fusedDescriptionAr: alert.fusedDescriptionAr,
                }
              : undefined,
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
            compact ? undefined : (
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                <span>بدأ من <span className="font-digits text-zinc-200">{elapsedText}</span></span>
                <span aria-hidden="true">·</span>
                <span>إيقافه هنا يُغلق تنبيه الهاتف فوراً</span>
              </div>
            )
          }
        />
      </div>
    </div>
  );
};

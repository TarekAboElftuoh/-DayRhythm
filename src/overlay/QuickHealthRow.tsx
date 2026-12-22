import React, { useState } from 'react';
import { Droplet, Pill } from 'lucide-react';
import type { WidgetSnapshotV1 } from '../app/widgetSnapshotBuilder';
import { GlassButton } from '../components/ui/GlassButton';
import type { QuickOverlayPayload } from '../types/rhythm/waveTwo';
import { triggerQuickHaptic } from './quickBridge';
import { resolveQuickHealth, submitQuickDose, submitQuickWater } from './quickPayload';
import { TimeText } from '../components/ui/TimeText';

export type QuickStatus = { tone: 'ok' | 'err'; text: string };

const UNSUPPORTED = 'تعذر الحفظ هنا، استخدم التطبيق';

/**
 * One-tap water and the next medication dose. The dose card stays unnamed: this overlay can
 * sit over other apps, so the medication name is not printed here.
 */
export const QuickHealthRow: React.FC<{
  payload: QuickOverlayPayload | null;
  snapshot: WidgetSnapshotV1 | null;
  onStatus: (s: QuickStatus) => void;
  onDone: () => void;
  nowMs?: number;
}> = ({ payload, snapshot, onStatus, onDone, nowMs = Date.now() }) => {
  const { water, nextDose } = resolveQuickHealth(payload, snapshot);
  const [added, setAdded] = useState(0);
  const [sent, setSent] = useState(false);
  const safeAt = nextDose?.earliestSafeDoseAtMs ?? null;
  const tooEarly = Boolean(nextDose && !nextDose.taken && safeAt !== null && safeAt > nowMs);
  const canUndo = Boolean(nextDose?.taken && nextDose.canUndo);

  const addWater = () => {
    triggerQuickHaptic('click');
    if (!submitQuickWater()) { onStatus({ tone: 'err', text: UNSUPPORTED }); return; }
    setAdded((n) => n + 1);
    onDone();
    onStatus({ tone: 'ok', text: 'أُضيف كوب ماء' });
  };

  const confirmDose = () => {
    if (!nextDose) return;
    triggerQuickHaptic('click');
    // The snapshot can be minutes old, so re-check the clock at tap time.
    if (!canUndo && safeAt !== null && safeAt > Date.now()) {
      onStatus({ tone: 'err', text: 'لم يحن وقت الجرعة الآمن بعد' });
      return;
    }
    if (!submitQuickDose(nextDose, canUndo)) { onStatus({ tone: 'err', text: UNSUPPORTED }); return; }
    setSent(true);
    onDone();
    onStatus({ tone: 'ok', text: canUndo ? 'تم التراجع عن الجرعة' : 'تم تسجيل الجرعة' });
  };

  const safeClock = tooEarly && safeAt !== null
    ? new Date(safeAt).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: snapshot?.timeZone })
    : '';

  return (
    <div className="flex flex-wrap items-stretch gap-2">
      <GlassButton variant="pill" size="md" onClick={addWater} className="min-h-[44px] flex-1">
        <Droplet strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
        <span><bdi dir="ltr">+1</bdi> كوب ماء</span>
        {water && (
          <span className="font-mono-tabular text-[var(--text-muted)]">
            <bdi dir="ltr">{water.count + added}/{water.goal}</bdi>
          </span>
        )}
      </GlassButton>
      {nextDose && (
        <div className="flex-[2] min-w-[200px] flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-locked)] ps-3 pe-1 py-1">
          <div className="min-w-0 flex items-center gap-2 text-xs">
            <Pill strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />
            <div className="min-w-0">
              <div>الجرعة التالية · <TimeText value={nextDose.time12h} /></div>
              {tooEarly && <div className="text-[var(--text-muted)]">آمنة بعد <bdi dir="ltr">{safeClock}</bdi></div>}
            </div>
          </div>
          {(!nextDose.taken || canUndo) && (
            <GlassButton
              variant="default"
              size="md"
              onClick={confirmDose}
              disabled={sent || tooEarly}
              className="min-h-[44px] min-w-[44px] shrink-0"
            >
              {canUndo ? 'تراجع' : 'تناولت الجرعة'}
            </GlassButton>
          )}
        </div>
      )}
    </div>
  );
};

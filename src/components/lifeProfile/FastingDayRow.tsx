import React, { useState } from 'react';
import { RotateCcw, Sun } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { loadSpecialFastDecisions, saveSpecialFastDecision } from '../../utils/specialFastDecisions';
import { ConfirmFooter } from '../ui/ConfirmFooter';
import { FormSection } from '../medications/form/FormSection';

export interface FastingDayControl {
  todayIso: string;
  isFastingToday: boolean;
  autoFastToday: boolean;
  fastingReasonAr: string;
  onChange: (next: 'auto' | 'fasting' | 'normal') => void;
  showToast?: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

const ACTION =
  'min-h-[44px] min-w-[44px] px-3 rounded-xl border text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 dr-press dr-press--chip cursor-pointer transition-colors duration-200 motion-reduce:transition-none whitespace-nowrap';

/** Breaking an auto fast marks today normal; breaking an extra fast just drops it. */
export const breakFastTarget = (autoFastToday: boolean) => (autoFastToday ? 'normal' : 'auto');

/** A declined Arafah/Ashura forces today normal whatever the override says, so resuming must answer it too. */
export function liftDeclinedSpecialFast(todayIso: string): void {
  if (loadSpecialFastDecisions()[todayIso] === 'normal') saveSpecialFastDecision(todayIso, 'fasting');
}

export const FastingDayView: React.FC<
  Pick<FastingDayControl, 'isFastingToday' | 'fastingReasonAr'> & {
    confirming: boolean;
    onAsk: () => void;
    onCancel: () => void;
    onBreak: () => void;
    onResume: () => void;
  }
> = (p) => (
  <div className="mt-3 pt-3 border-t border-hairline">
    <p className="text-[13px] text-ink mb-2">
      {p.isFastingToday ? (
        <span className="font-semibold">{p.fastingReasonAr || 'صيام اليوم'}</span>
      ) : (
        <>
          <span className="font-semibold">يوم عادي</span>
          <span className="text-[var(--text-muted)]"> · {p.fastingReasonAr || 'إفطار مستثنى لليوم'}</span>
        </>
      )}
    </p>
    <FormSection view={!p.isFastingToday ? 'resume' : p.confirming ? 'confirm' : 'break'}>
      {!p.isFastingToday ? (
        <button type="button" onClick={p.onResume} aria-label="العودة إلى وضع الصيام اليوم" className={`${ACTION} w-full border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]`}>
          <RotateCcw strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>العودة للصيام</span>
        </button>
      ) : p.confirming ? (
        <div className="space-y-2">
          <p className="text-[13px] text-ink">تحويل اليوم إلى يوم عادي؟</p>
          <ConfirmFooter tone="primary" labels={{ idle: 'تأكيد الإفطار' }} onCancel={p.onCancel} onConfirm={p.onBreak} />
        </div>
      ) : (
        <button type="button" onClick={p.onAsk} className={`${ACTION} w-full border-[var(--border-subtle)] bg-[var(--bg-surface)] text-ink`}>
          <Sun strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>إفطار اليوم</span>
        </button>
      )}
    </FormSection>
  </div>
);

/** Today's fast inside Settings. Breaking it needs a confirm step; resuming is one tap. */
export const FastingDayRow: React.FC<FastingDayControl> = ({
  todayIso, isFastingToday, autoFastToday, fastingReasonAr, onChange, showToast,
}) => {
  const [confirming, setConfirming] = useState(false);
  const [seenFasting, setSeenFasting] = useState(isFastingToday);
  // The fast can change elsewhere (new day, sync): never leave a stale confirm armed.
  if (seenFasting !== isFastingToday) {
    setSeenFasting(isFastingToday);
    setConfirming(false);
  }

  const change = (next: 'auto' | 'normal', message: string) => {
    haptic('tick');
    setConfirming(false);
    onChange(next);
    showToast?.(message, 'info');
  };

  return (
    <FormSection show={isFastingToday || autoFastToday}>
      <FastingDayView
        isFastingToday={isFastingToday}
        fastingReasonAr={fastingReasonAr}
        confirming={confirming}
        onAsk={() => setConfirming(true)}
        onCancel={() => setConfirming(false)}
        onBreak={() => change(breakFastTarget(autoFastToday), 'تم تحويل اليوم ليوم عادي')}
        onResume={() => {
          liftDeclinedSpecialFast(todayIso);
          change('auto', 'تمت العودة لوضع الصيام اليوم');
        }}
      />
    </FormSection>
  );
};

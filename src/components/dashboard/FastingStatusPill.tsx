import React, { useId, useState } from 'react';
import { ChevronDown, Moon, RotateCcw, Sun } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { NoticeBanner } from '../ui/NoticeBanner';
import { ConfirmFooter } from '../ui/ConfirmFooter';
import { FormSection } from '../medications/form/FormSection';

export interface FastingStatusPillProps {
  isFastingToday: boolean;
  autoFastToday: boolean;
  fastingReasonAr: string;
  onChangeFastingOverride?: (next: 'auto' | 'fasting' | 'normal') => void;
  showToast?: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

const ACTION =
  'min-h-[44px] min-w-[44px] px-3 rounded-xl border text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 dr-press dr-press--chip cursor-pointer transition-colors duration-200 motion-reduce:transition-none whitespace-nowrap';
const NEUTRAL = `${ACTION} border-[var(--border-subtle)] bg-[var(--bg-surface)] text-ink hover:border-[var(--dr-aqua)]/45`;

/** Today's fast status. Breaking the fast sits behind an options menu and a confirm step; resuming is one tap. */
export const FastingStatusPill: React.FC<FastingStatusPillProps> = ({
  isFastingToday,
  autoFastToday,
  fastingReasonAr,
  onChangeFastingOverride,
  showToast,
}) => {
  const visible = Boolean(onChangeFastingOverride) && (isFastingToday || autoFastToday);

  const [step, setStep] = useState<'closed' | 'menu' | 'confirm'>('closed');
  const [seenFasting, setSeenFasting] = useState(isFastingToday);
  const menuId = useId();
  // The fast can change elsewhere (new day, sync): never leave a stale menu armed.
  if (seenFasting !== isFastingToday) {
    setSeenFasting(isFastingToday);
    setStep('closed');
  }

  const change = (next: 'auto' | 'normal', message: string) => {
    if (!onChangeFastingOverride) return;
    haptic('tick');
    setStep('closed');
    onChangeFastingOverride(next);
    showToast?.(message, 'info');
  };

  return (
    <NoticeBanner tone="info" show={visible} className="py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 text-[13px]">
          {isFastingToday ? (
            <>
              <Moon strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              <span className="font-semibold text-ink">{fastingReasonAr || 'صيام اليوم'}</span>
            </>
          ) : (
            <>
              <Sun strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span className="font-semibold text-ink">يوم عادي</span>
              <span className="text-[var(--text-muted)]">· {fastingReasonAr || 'إفطار مستثنى لليوم'}</span>
            </>
          )}
        </div>

        {isFastingToday ? (
          <button
            type="button"
            onClick={() => setStep(step === 'closed' ? 'menu' : 'closed')}
            aria-expanded={step !== 'closed'}
            aria-controls={menuId}
            className={NEUTRAL}
          >
            <span>خيارات</span>
            <ChevronDown
              strokeWidth={1.75}
              aria-hidden="true"
              className={`w-4 h-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${step === 'closed' ? '' : 'rotate-180'}`}
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => change('auto', 'تمت العودة لوضع الصيام اليوم')}
            aria-label="العودة إلى وضع الصيام اليوم"
            className={`${ACTION} border-[var(--dr-aqua)]/40 bg-[color-mix(in_srgb,var(--dr-aqua)_15%,var(--bg-canvas))] sun:bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/25`}
          >
            <RotateCcw strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>العودة للصيام</span>
          </button>
        )}
      </div>

      <div id={menuId}>
        <FormSection show={isFastingToday && step !== 'closed'} view={step === 'confirm' ? 'confirm' : 'menu'}>
          {step === 'confirm' ? (
            <div className="space-y-2 pt-2">
              <p className="text-[13px] text-ink">تحويل اليوم إلى يوم عادي؟</p>
              <ConfirmFooter
                tone="primary"
                labels={{ idle: 'تأكيد الإفطار' }}
                onCancel={() => setStep('closed')}
                onConfirm={() => change(autoFastToday ? 'normal' : 'auto', 'تم تحويل اليوم ليوم عادي')}
              />
            </div>
          ) : (
            <div className="pt-2">
              <button type="button" onClick={() => setStep('confirm')} className={NEUTRAL}>
                <Sun strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>إفطار اليوم</span>
              </button>
            </div>
          )}
        </FormSection>
      </div>
    </NoticeBanner>
  );
};

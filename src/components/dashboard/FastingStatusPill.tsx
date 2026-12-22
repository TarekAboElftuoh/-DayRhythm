import React from 'react';
import { Moon, RotateCcw, Sun } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { NoticeBanner } from '../ui/NoticeBanner';

export interface FastingStatusPillProps {
  isFastingToday: boolean;
  autoFastToday: boolean;
  fastingReasonAr: string;
  onChangeFastingOverride?: (next: 'auto' | 'fasting' | 'normal') => void;
  showToast?: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

/** Compact one-tap switch to convert today's fast into a normal day (today only) or revert. */
export const FastingStatusPill: React.FC<FastingStatusPillProps> = ({
  isFastingToday,
  autoFastToday,
  fastingReasonAr,
  onChangeFastingOverride,
  showToast,
}) => {
  const visible = Boolean(onChangeFastingOverride) && (isFastingToday || autoFastToday);

  const handleToggle = () => {
    if (!onChangeFastingOverride) return;
    haptic('tick');
    if (isFastingToday) {
      onChangeFastingOverride(autoFastToday ? 'normal' : 'auto');
      showToast?.('تم تحويل اليوم ليوم عادي', 'info');
    } else {
      onChangeFastingOverride('auto');
      showToast?.('تمت العودة لوضع الصيام اليوم', 'info');
    }
  };

  return (
    <NoticeBanner
      tone="info"
      show={visible}
      className="flex flex-wrap items-center justify-between gap-2 py-2"
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0 text-[13px]">
        {isFastingToday ? (
          <>
            <Moon
              strokeWidth={1.75}
              className="w-4 h-4 shrink-0 text-[var(--dr-aqua)] transition-colors duration-200 motion-reduce:transition-none"
              aria-hidden="true"
            />
            <span className="font-semibold text-ink">{fastingReasonAr || 'صيام اليوم'}</span>
          </>
        ) : (
          <>
            <Sun
              strokeWidth={1.75}
              className="w-4 h-4 shrink-0 text-[var(--text-muted)] transition-colors duration-200 motion-reduce:transition-none"
              aria-hidden="true"
            />
            <span className="font-semibold text-ink">يوم عادي</span>
            <span className="text-[var(--text-muted)]">· {fastingReasonAr || 'إفطار مستثنى لليوم'}</span>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={handleToggle}
        aria-label={isFastingToday ? 'تحويل اليوم إلى يوم عادي' : 'العودة إلى وضع الصيام اليوم'}
        className={
          isFastingToday
            ? 'min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-ink text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 dr-press dr-press--chip cursor-pointer transition-colors duration-200 motion-reduce:transition-none hover:border-[var(--dr-aqua)]/45 hover:text-[var(--dr-aqua)] whitespace-nowrap'
            : 'min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[var(--dr-aqua)]/40 bg-[color-mix(in_srgb,var(--dr-aqua)_15%,var(--bg-canvas))] sun:bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 dr-press dr-press--chip cursor-pointer transition-colors duration-200 motion-reduce:transition-none hover:bg-[var(--dr-aqua)]/25 whitespace-nowrap'
        }
      >
        {isFastingToday ? (
          <>
            <Sun strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>إفطار اليوم</span>
          </>
        ) : (
          <>
            <RotateCcw strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>العودة للصيام</span>
          </>
        )}
      </button>
    </NoticeBanner>
  );
};

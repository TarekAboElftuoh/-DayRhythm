import React from 'react';
import { Link2, X } from 'lucide-react';
import type { AppLanguage, MedDoseAnchor } from '../../../types/dayrhythm';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import type { MedAnchorContext } from '../../../engines/rhythm/medAnchorEdge';
import { haptic } from '../../../services/hapticBridge';
import { draftDoseTime24 } from './medDraft';

export interface DoseChipListProps {
  times24: readonly string[];
  doseAnchors?: Readonly<Record<string, MedDoseAnchor>>;
  anchorCtx?: MedAnchorContext;
  onRemove: (time24: string) => void;
  maxDoses?: number;
  language?: AppLanguage;
  emptyText?: string;
  className?: string;
}

/**
 * Displays selected dose times (max 6) with >= 44x44px remove button hit targets.
 */
export const DoseChipList: React.FC<DoseChipListProps> = ({
  times24,
  doseAnchors,
  anchorCtx,
  onRemove,
  maxDoses = 6,
  language = 'ar',
  emptyText = 'لم يتم تحديد مواعيد جرعات بعد',
  className = '',
}) => {
  const visible = times24.slice(0, maxDoses);

  if (visible.length === 0) {
    return (
      <p dir="rtl" className={`text-xs text-[var(--text-muted)] ${className}`.trim()}>
        {emptyText}
      </p>
    );
  }

  return (
    <div dir="rtl" className={`flex flex-wrap gap-2 ${className}`.trim()}>
      {visible.map((t24) => {
        const displayTime24 = doseAnchors ? draftDoseTime24(t24, doseAnchors, anchorCtx) : t24;
        const label12 = formatTime24To12h(displayTime24, language);
        return (
          <div
            key={t24}
            className="inline-flex items-center min-h-[44px] ps-3 rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] [html.theme-sun_&]:border-[#0a7a61]/40 [html.theme-sun_&]:bg-[#0a7a61]/10 [html.theme-sun_&]:text-[#0a6650]!"
          >
            {doseAnchors?.[t24] && (
              <Link2 role="img" aria-label="جرعة مرتبطة" className="me-1 h-3.5 w-3.5 text-[var(--text-muted)]" />
            )}
            <bdi dir="ltr" className="font-mono-tabular text-xs font-semibold">
              {label12}
            </bdi>
            <button
              type="button"
              onClick={() => {
                haptic('tick');
                onRemove(t24);
              }}
              aria-label={`إزالة جرعة ${label12}`}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-e-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <X strokeWidth={1.75} className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

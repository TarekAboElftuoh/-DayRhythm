import React from 'react';
import { X } from 'lucide-react';
import type { AppLanguage } from '../../../types/dayrhythm';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { haptic } from '../../../services/hapticBridge';

export interface DoseChipListProps {
  times24: readonly string[];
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
  onRemove,
  maxDoses = 6,
  language = 'ar',
  emptyText = 'لم يتم تحديد مواعيد جرعات بعد',
  className = '',
}) => {
  const visible = times24.slice(0, maxDoses);

  if (visible.length === 0) {
    return (
      <p dir="rtl" className={`text-xs text-zinc-500 [html.theme-sun_&]:text-zinc-600 ${className}`.trim()}>
        {emptyText}
      </p>
    );
  }

  return (
    <div dir="rtl" className={`flex flex-wrap gap-2 ${className}`.trim()}>
      {visible.map((t24) => {
        const label12 = formatTime24To12h(t24, language);
        return (
          <div
            key={t24}
            className="inline-flex items-center min-h-[44px] ps-3 rounded-xl border border-[#7FFFD4]/40 bg-[#7FFFD4]/10 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/40 [html.theme-sun_&]:bg-[#0a7a61]/10 [html.theme-sun_&]:text-[#0a7a61]"
          >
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
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-e-xl text-zinc-400 hover:text-white [html.theme-sun_&]:text-zinc-600 [html.theme-sun_&]:hover:text-black cursor-pointer transition-colors"
            >
              <X strokeWidth={1.75} className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

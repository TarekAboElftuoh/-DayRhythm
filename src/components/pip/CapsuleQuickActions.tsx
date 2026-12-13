import React from 'react';
import { Check, Droplets, Pill } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';

export interface CapsuleQuickActionsProps {
  quickDoneFlash: string | null;
  onFlashQuickDone: (msg: string) => void;
  onQuickLogWater?: () => void;
  nextMedicationQuick?: { id: string; name: string; doseTime24?: string; timeLabel?: string } | null;
  onQuickTakeMedication?: (id: string, doseTime24?: string) => void;
}

export const CapsuleQuickActions: React.FC<CapsuleQuickActionsProps> = ({
  quickDoneFlash,
  onFlashQuickDone,
  onQuickLogWater,
  nextMedicationQuick,
  onQuickTakeMedication,
}) => {
  if (!onQuickLogWater && !(nextMedicationQuick && onQuickTakeMedication)) return null;

  return (
    <div className="space-y-2 border-b border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] pb-3">
      <div className="px-1 text-xs font-semibold text-[var(--text-muted)]">تسجيل سريع</div>
      {quickDoneFlash && (
        <div
          role="status"
          className="rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-3 py-2 text-xs font-semibold text-emerald-300 [html.theme-sun_&]:text-emerald-700 flex items-center gap-2"
        >
          <Check strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{quickDoneFlash}</span>
        </div>
      )}
      <div className="space-y-2">
        {onQuickLogWater && (
          <GlassButton
            variant="default"
            size="sm"
            onClick={() => {
              onQuickLogWater();
              onFlashQuickDone('تم تسجيل كوب ماء');
            }}
            className="w-full !justify-between text-start"
          >
            <span className="flex items-center gap-2">
              <Droplets strokeWidth={1.75} className="w-4 h-4 text-sky-300 [html.theme-sun_&]:text-sky-700 shrink-0" aria-hidden="true" />
              <span>سجّل كوب ماء</span>
            </span>
            <bdi dir="ltr" className="font-mono-tabular text-xs text-sky-300 [html.theme-sun_&]:text-sky-700">
              +1
            </bdi>
          </GlassButton>
        )}
        {nextMedicationQuick && onQuickTakeMedication && (
          <GlassButton
            variant="default"
            size="sm"
            onClick={() => {
              onQuickTakeMedication(nextMedicationQuick.id, nextMedicationQuick.doseTime24);
              onFlashQuickDone(`تم تسجيل ${nextMedicationQuick.name}`);
            }}
            className="w-full min-w-0 !justify-between text-start"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Pill strokeWidth={1.75} className="w-4 h-4 text-rose-300 [html.theme-sun_&]:text-rose-700 shrink-0" aria-hidden="true" />
              <span className="truncate">أخذت {nextMedicationQuick.name}</span>
            </span>
            {nextMedicationQuick.timeLabel && (
              <bdi className="font-mono-tabular text-xs text-rose-300 [html.theme-sun_&]:text-rose-700 shrink-0">
                {nextMedicationQuick.timeLabel}
              </bdi>
            )}
          </GlassButton>
        )}
      </div>
    </div>
  );
};

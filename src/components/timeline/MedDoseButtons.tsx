import React, { createContext, useContext } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { TimelineMedSlot } from '../../engines/rhythm/timelineTypes';

/** Set only where doses may be logged (today). Without it the buttons just show the taken state. */
export const MedDoseToggleContext = createContext<((medId: string, doseKey: string) => void) | null>(null);

/** One button per dose of a medication row; doses sharing the row are logged one by one. */
export const MedDoseButtons: React.FC<{ med: TimelineMedSlot; title: string; compact?: boolean }> = ({ med, title, compact }) => {
  const onToggle = useContext(MedDoseToggleContext);
  return (
    <div className="flex shrink-0 items-center gap-1">
      {med.doses.map((dose) => {
        const Icon = dose.taken ? CheckCircle2 : Circle;
        return (
          <button
            key={dose.key}
            type="button"
            disabled={!onToggle}
            aria-pressed={dose.taken}
            aria-label={`${title} · ${formatTime24To12h(dose.key, 'ar')} · ${dose.taken ? 'تم' : 'لم تؤخذ'}`}
            // Keep the host card from starting a drag or opening its editor.
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onToggle?.(med.id, dose.key); }}
            className={`dr-press dr-press--chip flex items-center justify-center rounded-full transition-colors ${dose.taken ? 'text-[var(--dr-success)]' : 'text-[var(--text-muted)]'} ${
              onToggle ? 'pointer-events-auto cursor-pointer hover:text-[var(--dr-aqua)]' : ''
            } ${compact ? 'relative h-4 w-4 after:absolute after:-inset-x-1 after:-inset-y-2.5' : 'min-h-11 min-w-11'}`}
          >
            <Icon strokeWidth={1.75} className={compact ? 'h-3.5 w-3.5' : 'h-5 w-5'} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
};

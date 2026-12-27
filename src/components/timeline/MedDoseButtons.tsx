import React, { createContext, useContext } from 'react';
import { CircleCheck, Circle } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { TimelineMedSlot } from '../../engines/rhythm/timelineTypes';

/** Set only where doses may be logged (today). Without it the buttons just show the taken state. */
export const MedDoseToggleContext = createContext<((medId: string, doseKey: string) => void) | null>(null);

/** Opens the dose sheet for a medication pill on the grid; set only where doses may be logged. */
export const MedDoseSheetContext = createContext<((blockId: string) => void) | null>(null);

/**
 * Cover for a 20px grid pill. The pill is too small to log a dose safely, so its 44px target only
 * opens the sheet. Events stop here because a docked pill sits inside a draggable card.
 */
export const MedPillButton: React.FC<{ blockId: string; label: string }> = ({ blockId, label }) => {
  const openSheet = useContext(MedDoseSheetContext);
  if (!openSheet) return null;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={`فتح جرعات ${label}`}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); openSheet(blockId); }}
      className="pointer-events-auto absolute inset-0 cursor-pointer rounded-[inherit] transition-colors hover:bg-ink/5 active:bg-ink/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)] after:absolute after:inset-x-0 after:top-1/2 after:h-[44px] after:-translate-y-1/2 after:content-['']"
    />
  );
};

/** Taken state of a grid pill, display only. */
export const MedPillGlyph: React.FC<{ med: TimelineMedSlot }> = ({ med }) => {
  const taken = med.doses.every((dose) => dose.taken);
  const Icon = taken ? CircleCheck : Circle;
  return <Icon strokeWidth={1.75} className={`h-3.5 w-3.5 shrink-0 ${taken ? 'text-[var(--dr-success)]' : 'text-[var(--text-muted)]'}`} aria-hidden="true" />;
};

/** One button per dose of a medication row; doses sharing the row are logged one by one. */
export const MedDoseButtons: React.FC<{ med: TimelineMedSlot; title: string }> = ({ med, title }) => {
  const onToggle = useContext(MedDoseToggleContext);
  return (
    <div className="flex shrink-0 items-center gap-1">
      {med.doses.map((dose) => {
        const Icon = dose.taken ? CircleCheck : Circle;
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
            className={`dr-press dr-press--chip flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors ${dose.taken ? 'text-[var(--dr-success)]' : 'text-[var(--text-muted)]'} ${
              onToggle ? 'pointer-events-auto cursor-pointer hover:text-[var(--dr-aqua)]' : ''
            }`}
          >
            <Icon strokeWidth={1.75} className="h-5 w-5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
};

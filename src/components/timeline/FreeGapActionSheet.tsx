import React, { useEffect, useRef } from 'react';
import { useSheetSweep } from './useSheetSweep';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { CalendarPlus, Plus, Repeat, X, type LucideIcon } from 'lucide-react';
import { formatMinutes12h, formatMinutes24h } from '../../engines/prayerEngine';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { openEventAt } from '../dashboard/openEventAt';
import type { DashboardController } from '../dashboard/useDashboardController';
import type { GapSlot } from '../dashboard/useFreeGapPicker';
import { useTaskCreateHost } from '../tasks/TaskEditorHostContext';
import { SCRUB_SPRING } from '../ui/scrub/tokens';
import { sheetBackdrop, sheetHandle, sheetPanel } from '../ui/sheetTokens';

interface Props {
  d: DashboardController;
  dateIso: string;
  slot: GapSlot | null;
  onClose: () => void;
}

const ActionBtn: React.FC<{ icon: LucideIcon; label: string; onClick: () => void }> = ({
  icon: Icon, label, onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex min-h-12 min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-[var(--bg-surface)] px-2 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition-[background-color,border-color,color] duration-150 hover:border-[var(--dr-aqua)]/40 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] sm:flex-row sm:gap-2 sm:px-3 sm:text-sm"
  >
    <Icon strokeWidth={1.75} className="h-5 w-5 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
    <span className="min-w-0 truncate">{label}</span>
  </button>
);

/** What to do with a tapped free gap: floating bottom sheet on mobile, centered card on desktop. */
export const FreeGapActionSheet: React.FC<Props> = ({ d, dateIso, slot, onClose }) => {
  const createTask = useTaskCreateHost();
  const open = slot !== null;
  const panelRef = useSheetSweep(open);
  const pressOnScrim = useRef(false);
  useBackPressHandler(open, onClose, 'sheet');

  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;
  const defaultMin = slot ? Math.min(slot.lengthMin, 30) : 30;

  return createPortal(
    <AnimatePresence>
      {slot && (
        <m.div
          dir="rtl" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          className={sheetBackdrop}
          onPointerDown={(e) => { pressOnScrim.current = e.target === e.currentTarget; }}
          onClick={(e) => { if (pressOnScrim.current && e.target === e.currentTarget) onClose(); }}
        >
          <m.div
            ref={panelRef} data-sweep-scope="modal" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="free-gap-sheet-title"
            initial={{ y: 36, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 28, opacity: 0 }}
            transition={SCRUB_SPRING} className={`${sheetPanel} outline-none`}
          >
            <div className={sheetHandle} aria-hidden="true" />
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-4 py-3">
              <div className="min-w-0">
                <h2 id="free-gap-sheet-title" className="text-base font-bold">وقت فاضي · {formatDurationAr(slot.lengthMin)}</h2>
                <div className="text-xs text-[var(--text-muted)]">
                  من <bdi>{formatMinutes12h(slot.startMin, d.language)}</bdi> إلى <bdi>{formatMinutes12h(slot.startMin + slot.lengthMin, d.language)}</bdi>
                </div>
              </div>
              <button
                type="button" onClick={onClose} aria-label="إغلاق"
                className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]"
              >
                <X strokeWidth={1.75} className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>

            <div className="px-4 py-3">
              <div className="grid grid-flow-col auto-cols-fr gap-2">
                {d.calendarConnected && (
                  <ActionBtn icon={CalendarPlus} label="إضافة حدث" onClick={() => { onClose(); openEventAt(d, dateIso, slot.startMin); }} />
                )}
                {createTask && (
                  <ActionBtn
                    icon={Plus} label="إضافة مهمة"
                    onClick={() => { onClose(); createTask({ scheduledDate: dateIso, scheduledTime: formatMinutes24h(slot.startMin) }); }}
                  />
                )}
                {d.onAddHabit && (
                  <ActionBtn icon={Repeat} label="إضافة عادة" onClick={() => { onClose(); d.openHabitAt(slot.startMin, defaultMin); }} />
                )}
              </div>
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

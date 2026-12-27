import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { CalendarClock } from 'lucide-react';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { useSheetSweep } from '../timeline/useSheetSweep';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { useModalMotion } from '../ui/modalMotion';
import { sheetBackdrop, sheetPanel, sheetTitle } from '../ui/sheetTokens';
import { HabitUpcomingList, type HabitUpcomingListProps } from './HabitUpcomingList';

interface Props extends HabitUpcomingListProps {
  open: boolean;
  onClose: () => void;
}

/** Scheduled habits outside today: floating bottom sheet on mobile, centered card on desktop. */
export function HabitUpcomingSheet({ open, onClose, onEdit, ...list }: Props) {
  const motion = useModalMotion();
  const panelRef = useSheetSweep(open);
  const pressOnScrim = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useBackPressHandler(open, onClose, 'sheet');

  useEffect(() => {
    if (!open) return undefined;
    const origin = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true });
    };
  }, [open, panelRef]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <m.div
          key="habit-upcoming" dir="rtl" {...motion.backdrop} className={sheetBackdrop}
          onPointerDown={(e) => { pressOnScrim.current = e.target === e.currentTarget; }}
          onClick={(e) => { if (pressOnScrim.current && e.target === e.currentTarget) onClose(); }}
        >
          <m.div
            ref={panelRef} data-sweep-scope="modal" tabIndex={-1} role="dialog" aria-modal="true"
            aria-labelledby="habit-upcoming-title" {...motion.sheet} className={`${sheetPanel} outline-none`}
          >
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-2">
              <h2 id="habit-upcoming-title" className={`${sheetTitle} flex min-w-0 items-center gap-2`}>
                <CalendarClock strokeWidth={1.75} className="size-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
                <span>العادات المجدولة</span>
              </h2>
              <ModalCloseButton onClose={onClose} />
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              <HabitUpcomingList {...list} onEdit={(habit) => { onClose(); onEdit(habit); }} />
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

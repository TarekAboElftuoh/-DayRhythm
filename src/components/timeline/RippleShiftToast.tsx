import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { Undo2 } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { SPRING_SNAPPY } from './types';

const TOAST_MS = 6000;

/** Count of items the last ripple moved; cleared after 6 s or on undo. */
export function useRippleToast() {
  const [shown, setShown] = useState<{ count: number; shiftMin: number } | null>(null);
  const timerRef = useRef<number | null>(null);
  const clear = useCallback(() => {
    if (timerRef.current !== null) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    setShown(null);
  }, []);
  const show = useCallback((count: number, shiftMin: number) => {
    clear();
    setShown({ count, shiftMin });
    timerRef.current = window.setTimeout(() => { timerRef.current = null; setShown(null); }, TOAST_MS);
  }, [clear]);
  useEffect(() => () => { if (timerRef.current !== null) window.clearTimeout(timerRef.current); }, []);
  return { shown, show, clear };
}

export const RippleShiftToast: React.FC<{ shown: { count: number; shiftMin: number } | null; onUndo: () => void }> = ({ shown, onUndo }) => (
  <AnimatePresence>
    {shown && (
      <m.div
        role="status" aria-live="polite" dir="rtl"
        initial={{ opacity: 0, y: 16, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: 12, x: '-50%' }}
        transition={SPRING_SNAPPY}
        className="fixed bottom-[calc(11.25rem+env(safe-area-inset-bottom))] sm:bottom-24 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-2 glass-pill rounded-full px-3.5 py-2 dr-phone-meta text-xs"
      >
        <span className="whitespace-nowrap font-medium text-ink">تمت إزاحة <bdi dir="ltr">{shown.count}</bdi> مواعيد <bdi dir="ltr">+{shown.shiftMin}</bdi> د</span>
        <button type="button" onClick={() => { haptic('click'); onUndo(); }} className="dr-press dr-press--chip inline-flex min-h-11 items-center gap-1 rounded-full bg-[var(--dr-aqua)]/15 px-2.5 py-1 font-bold text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/25 cursor-pointer">
          <Undo2 className="w-3.5 h-3.5" aria-hidden="true" /><span>تراجع</span>
        </button>
      </m.div>
    )}
  </AnimatePresence>
);

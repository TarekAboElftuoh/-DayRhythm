import React, { useCallback, useEffect, useRef, useState } from 'react';
import { haptic } from '../../services/hapticBridge';
import { UndoPill } from '../ui/UndoPill';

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

/** Lives in the shared undo dock, so an alert card never covers it. */
export const RippleShiftToast: React.FC<{ shown: { count: number; shiftMin: number } | null; onUndo: () => void }> = ({ shown, onUndo }) => (
  <UndoPill
    id={shown ? `ripple-${shown.count}-${shown.shiftMin}` : null}
    label={shown && <>تمت إزاحة <bdi dir="ltr">{shown.count}</bdi> مواعيد <bdi dir="ltr">+{shown.shiftMin}</bdi> د</>}
    onUndo={() => { haptic('click'); onUndo(); }}
  />
);

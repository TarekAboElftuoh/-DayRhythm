import { useCallback, useEffect, useRef, useState } from 'react';
import type { HabitDragToastState } from './types';

const HABIT_TOAST_MS = 5000;

export function useHabitDragToast() {
  const [habitToast, setHabitToast] = useState<HabitDragToastState | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearHabitToast = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHabitToast(null);
  }, []);

  const showHabitToast = useCallback((toast: HabitDragToastState) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setHabitToast(toast);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setHabitToast(null);
    }, HABIT_TOAST_MS);
  }, []);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  return { habitToast, showHabitToast, clearHabitToast };
}

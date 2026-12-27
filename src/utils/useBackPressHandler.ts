import { useEffect, useRef } from 'react';
import { registerBackPress, type BackPriority } from './backPressStack';

/** Registers once per open, so a re-render never moves this entry above a newer one. */
export function useBackPressHandler(open: boolean, handler: () => void, priority: BackPriority = 'modal'): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!open) return;
    return registerBackPress(() => handlerRef.current(), priority);
  }, [open, priority]);
}

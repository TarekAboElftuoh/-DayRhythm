import { useEffect, useRef } from 'react';
import { cancelSweep, clearSweepOnEnd, triggerSweep } from '../../hooks/useSweep';

export function useSheetSweep(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = ref.current;
    if (!open || !panel) return;
    const onEnd = (event: AnimationEvent) => {
      if (event.target === panel) clearSweepOnEnd(panel, event.animationName);
    };
    panel.addEventListener('animationend', onEnd);
    const timer = window.setTimeout(() => triggerSweep(panel), 200);
    return () => {
      window.clearTimeout(timer);
      panel.removeEventListener('animationend', onEnd);
      cancelSweep(panel);
    };
  }, [open]);
  return ref;
}

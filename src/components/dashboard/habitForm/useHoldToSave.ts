import { useEffect, useRef } from 'react';
import { animate, useMotionValue, type MotionValue } from 'framer-motion';
import { haptic } from '../../../services/hapticBridge';

const HOLD_MS = 450;

export interface HoldToSaveResult {
  holdProgress: MotionValue<number>;
  startHold: () => void;
  clearHold: () => void;
  onTap: () => void;
  onDeferred: () => void;
}

/** Tap = primary save, 450ms hold = deferred (مؤجلة) save with animated SVG progress ring. */
export function useHoldToSave(
  canHold: boolean,
  onTapSave: () => void,
  onDeferredSave: () => void,
): HoldToSaveResult {
  const holdTimer = useRef<number | null>(null);
  const holdFired = useRef(false);
  const holdProgress = useMotionValue(0);
  const deferredRef = useRef(onDeferredSave);
  deferredRef.current = onDeferredSave;

  useEffect(() => () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
  }, []);

  const clearHold = () => {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    animate(holdProgress, 0, { duration: 0.15 });
  };

  const startHold = () => {
    if (!canHold) return;
    holdFired.current = false;
    animate(holdProgress, 1, { duration: HOLD_MS / 1000, ease: 'linear' });
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      holdFired.current = true;
      haptic('click');
      deferredRef.current();
    }, HOLD_MS);
  };

  const onTap = () => {
    if (holdFired.current) {
      holdFired.current = false;
      return;
    }
    clearHold();
    haptic('tick');
    onTapSave();
  };

  const onDeferred = () => {
    clearHold();
    haptic('tick');
    onDeferredSave();
  };

  return { holdProgress, startHold, clearHold, onTap, onDeferred };
}

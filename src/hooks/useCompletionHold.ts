import { useEffect, useState } from 'react';
import { haptic } from '../services/hapticBridge';

export const COMPLETION_HOLD_MS = 320;

export interface CompletionHoldApi {
  held: ReadonlySet<string>;
  hold: (id: string) => void;
  release: (id: string) => void;
}

export interface CompletionHoldController extends CompletionHoldApi {
  dispose: () => void;
}

/** Pure memory-only timer controller backing `useCompletionHold`. */
export function createCompletionHoldController(
  onChange: (next: ReadonlySet<string>) => void,
  delayMs = COMPLETION_HOLD_MS,
  onAutoRelease: () => void = () => haptic('tick'),
): CompletionHoldController {
  let held = new Set<string>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const emit = () => onChange(new Set(held));

  const release = (id: string) => {
    const existing = timers.get(id);
    if (existing !== undefined) {
      clearTimeout(existing);
      timers.delete(id);
    }
    if (!held.delete(id)) return;
    emit();
  };

  const hold = (id: string) => {
    const existing = timers.get(id);
    if (existing !== undefined) clearTimeout(existing);
    if (!held.has(id)) {
      held.add(id);
      emit();
    }
    const timer = setTimeout(() => {
      timers.delete(id);
      if (!held.delete(id)) return;
      emit();
      onAutoRelease();
    }, delayMs);
    timers.set(id, timer);
  };

  const dispose = () => {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    held = new Set();
  };

  return { get held() { return held; }, hold, release, dispose };
}

/**
 * Memory-only 2-beat completion hold: keeps a newly completed item in place for 320ms
 * (check pop + sheen sweep), then releases with a tick haptic so it glides/exits cleanly.
 */
export function useCompletionHold(delayMs = COMPLETION_HOLD_MS): CompletionHoldApi {
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const [ctrl] = useState(() => createCompletionHoldController(setHeld, delayMs));

  useEffect(() => () => ctrl.dispose(), [ctrl]);

  return { held, hold: ctrl.hold, release: ctrl.release };
}

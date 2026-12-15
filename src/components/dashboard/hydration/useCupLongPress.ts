import { useCallback, useEffect, useRef, useState } from 'react';

/** Pointer hold that reveals a cup's time (mouse press-and-hold or touch long-press). */
export const CUP_LONG_PRESS_MS = 400;

/**
 * Long-press reveal for cup tiles. A press held past the delay shows `revealed` and swallows the
 * click that follows release, so it never logs or un-logs the cup. A short tap is untouched.
 */
export function useCupLongPress(delayMs = CUP_LONG_PRESS_MS) {
  const [revealed, setRevealed] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const swallowClick = useRef(false);

  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  const hide = useCallback(() => {
    clear();
    setRevealed(null);
  }, [clear]);
  useEffect(() => clear, [clear]);

  const bind = useCallback(
    (idx: number) => ({
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        swallowClick.current = false;
        clear();
        timer.current = window.setTimeout(() => {
          swallowClick.current = true;
          setRevealed(idx);
        }, delayMs);
      },
      onPointerUp: hide,
      onPointerLeave: hide,
      onPointerCancel: hide,
      onBlur: hide,
      // Touch long-press would otherwise open the browser's context menu.
      onContextMenu: (e: React.SyntheticEvent) => e.preventDefault(),
      /** True when this click ends a long-press and must not toggle the cup. */
      consumeClick: (): boolean => {
        const swallowed = swallowClick.current;
        swallowClick.current = false;
        return swallowed;
      },
    }),
    [clear, hide, delayMs]
  );

  return { revealed, bind };
}

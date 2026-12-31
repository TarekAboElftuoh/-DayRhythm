import { useReducedMotion } from 'framer-motion';
import { SCRUB_SPRING } from './scrub/tokens';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const MODAL_ENTER = { duration: 0.19, ease: EASE_OUT } as const;
/** Exit is shorter than enter so close feels crisp; retargets from current value on reopen. */
export const MODAL_EXIT = { duration: 0.12, ease: 'easeOut' } as const;

const FADE_IN = { opacity: 1, transition: MODAL_ENTER };
const FADE_OUT = { opacity: 0, transition: MODAL_EXIT };

/**
 * One `transform` string runs on the compositor. Separate `y`/`scale` values are written from JS on every frame,
 * which repaints the whole sheet while it slides (the "shiver" on the phone).
 */
export const slide = (y: number, scale = 1) => `translateY(${y}px) scale(${scale})`;

/**
 * Backdrop + panel motion props. The panel sits inside the backdrop, whose fade already covers it: a second fade on the
 * panel made it vanish before the scrim did, a dark hole on every close. Reduced motion: that fade only.
 */
export function useModalMotion() {
  const reduce = useReducedMotion();
  const phone = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 767px)').matches);
  // Growing a sheet that fills the phone moves every line in it on every frame, which reads as a shiver: slide only.
  const [enter, leave] = phone ? [slide(20), slide(12)] : [slide(8, 0.96), slide(4, 0.98)];
  return {
    backdrop: { initial: { opacity: 0 }, animate: FADE_IN, exit: FADE_OUT },
    sheet: reduce
      ? {}
      : {
          initial: { transform: slide(36) },
          animate: { transform: slide(0), transition: SCRUB_SPRING },
          exit: { transform: slide(20), transition: MODAL_EXIT },
        },
    panel: reduce
      ? {}
      : {
          initial: { transform: enter },
          animate: { transform: slide(0), transition: MODAL_ENTER },
          exit: { transform: leave, transition: MODAL_EXIT },
        },
  };
}

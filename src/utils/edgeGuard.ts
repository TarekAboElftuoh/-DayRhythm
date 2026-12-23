/** Physical screen-edge margin reserved for Android Predictive Back gestures. */
export const SCREEN_EDGE_GUARD_PX = 28;

/**
 * True when a primary pointer event starts outside the 28px left/right edge
 * guard so horizontal swipes and scrubs never fight system back gestures.
 */
export function canStartHorizontalGesture(
  event: Pick<PointerEvent, 'isPrimary' | 'button' | 'clientX'>,
  width = typeof window !== 'undefined' ? window.innerWidth : 0,
): boolean {
  if (!event.isPrimary || event.button !== 0) return false;
  if (width <= 0) return true;
  return event.clientX >= SCREEN_EDGE_GUARD_PX && event.clientX <= width - SCREEN_EDGE_GUARD_PX;
}

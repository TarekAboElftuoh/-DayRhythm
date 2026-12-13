const DISTANCE_PX = 72;
const FLICK_PX = 24;
const FLICK_VELOCITY = 500;

/** A long enough pull, or a quick flick in the direction already travelled. */
export function shouldDismiss(offsetX: number, velocityX: number): boolean {
  const distance = Math.abs(offsetX);
  if (distance > DISTANCE_PX) return true;
  return distance > FLICK_PX && Math.abs(velocityX) > FLICK_VELOCITY && Math.sign(velocityX) === Math.sign(offsetX);
}

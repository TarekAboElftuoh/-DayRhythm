import { isMobileDevice } from '../../services/platform';

/** PC only: focusing the composer on a phone opens the keyboard over the chat. */
export function shouldAutoFocusComposer(): boolean {
  if (typeof window === 'undefined' || isMobileDevice()) return false;
  return !window.matchMedia?.('(pointer: coarse)').matches;
}

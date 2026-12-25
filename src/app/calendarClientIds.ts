import type { CalendarActionProposal } from '../types/dayrhythm';

/**
 * Gives every create its Google id before the first attempt. A retry after a lost reply then hits the same
 * event (409) instead of adding a second one. Dashless hex is valid base32hex, as events.insert requires.
 */
export function withClientEventIds(actions: CalendarActionProposal[]): CalendarActionProposal[] {
  return actions.map((a) => a.operation === 'create' && !a.clientEventId
    ? { ...a, clientEventId: crypto.randomUUID().replace(/-/g, '') }
    : a);
}

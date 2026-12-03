import type { LifeProfile } from '../../types/rhythm/profile';

/** Protected minutes before every adhan: the user's lead, never under 5. Single source for checks, timeline and free windows. */
export const prayerPreBuffer = (profile?: Pick<LifeProfile, 'adhanLeadMinutes'>): number =>
  Math.max(5, profile?.adhanLeadMinutes ?? 0);

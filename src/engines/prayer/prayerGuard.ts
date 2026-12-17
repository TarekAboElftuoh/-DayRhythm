import type { LifeProfile } from '../../types/rhythm/profile';

/** Normalized pre-adhan alert lead in minutes (0..30). Mirror of astronomy.ts without importing it. */
export const normalizeLead = (n?: number): number =>
  Math.max(0, Math.min(30, Math.round(Number.isFinite(n) ? n! : 0)));

/** Protected minutes before every adhan: the user's lead, never under 5. Single source for checks, timeline and free windows. */
export const prayerPreBuffer = (profile?: Partial<Pick<LifeProfile, 'adhanLeadMinutes'>>): number =>
  Math.max(5, normalizeLead(profile?.adhanLeadMinutes));

import { safeTimeZone } from './browserTimeZone';

let active = '';

/** The app publishes travel/profile zone here for code with no React context. */
export function setActiveTimeZone(timeZone: string | undefined): void {
  active = timeZone ?? '';
}

export const getActiveTimeZone = (): string => safeTimeZone(active);

/** The same, but undefined while the app has published nothing. */
export const publishedTimeZone = (): string | undefined => (active ? safeTimeZone(active) : undefined);

/** The zone a request payload was built in: trip zone, then profile zone, then the app's. */
export const zoneOfSnapshot = (snapshot?: {
  lifeProfile?: { currentTimeZone?: string };
  travelState?: { active?: boolean; location?: { timeZone?: string } };
}): string =>
  safeTimeZone(
    (snapshot?.travelState?.active && snapshot.travelState.location?.timeZone) ||
      snapshot?.lifeProfile?.currentTimeZone || active
  );

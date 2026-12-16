import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { getTimeZoneUtcOffsetHours } from '../engines/prayerEngine';
import { cityForTimeZone } from '../engines/prayer/zoneCoords';
import type { LifeProfile } from '../types/dayrhythm';
import { hasSavedPreciseLocation } from './gpsGuards';
import type { GpsFix } from './travelGps';

/** A profile nobody has located yet: built-in coordinates and zone. */
export function isUnconfiguredLocation(p: LifeProfile): boolean {
  return p.locationSource === 'default' && !hasSavedPreciseLocation(p) && p.currentTimeZone === DEFAULT_LIFE_PROFILE.currentTimeZone;
}

/** Desktop first run; a zone-only guess is still worth refining. */
export const needsAutoLocate = (p: LifeProfile): boolean => p.locationSource === 'zone' || isUnconfiguredLocation(p);

/** Zone and coordinates always move together. */
export function zoneLocationFix(timeZone: string): GpsFix | null {
  const city = cityForTimeZone(timeZone);
  return city ? { lat: city.lat, lng: city.lng, cityName: city.nameAr, timeZone, source: 'zone' } : null;
}

export interface LocateDeps {
  browserTz: string;
  geolocationGranted: () => Promise<boolean>;
  fetchIp: (timeZone: string) => Promise<GpsFix | null>;
  apply: (fix: GpsFix) => void;
  detectGps: () => void | Promise<void>;
}

/** An IP answer on another clock than the device (VPN) is not trusted. */
const sameClock = (a: string, b: string): boolean => getTimeZoneUtcOffsetHours(a) === getTimeZoneUtcOffsetHours(b);

export async function autoLocateDesktop(profile: LifeProfile, d: LocateDeps): Promise<void> {
  if (!needsAutoLocate(profile)) return;
  const zoneFix = d.browserTz === profile.currentTimeZone ? null : zoneLocationFix(d.browserTz);
  if (zoneFix) d.apply(zoneFix);
  if (await d.geolocationGranted()) {
    await d.detectGps();
    return;
  }
  const ip = await d.fetchIp(d.browserTz);
  if (ip && sameClock(ip.timeZone, d.browserTz)) d.apply(ip);
}

/** The device zone changed on a phone. false = nothing could be located, so nothing was written. */
export async function followZoneChange(d: LocateDeps & { travelling: boolean }): Promise<boolean> {
  const granted = await d.geolocationGranted();
  // While travelling a bare time zone never rewrites home; only a real GPS fix moves the trip.
  if (d.travelling) {
    if (granted) await d.detectGps();
    return true;
  }
  const zoneFix = zoneLocationFix(d.browserTz);
  if (zoneFix) d.apply(zoneFix);
  if (granted) {
    await d.detectGps();
    return true;
  }
  if (zoneFix) return true;
  const ip = await d.fetchIp(d.browserTz);
  if (!ip || !sameClock(ip.timeZone, d.browserTz)) return false;
  d.apply({ ...ip, timeZone: d.browserTz });
  return true;
}

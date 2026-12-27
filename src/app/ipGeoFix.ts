import { resolveOfflineCityName } from '../engines/prayerEngine';
import type { GpsFix } from './travelGps';

/** Approximate position from the caller's IP; null when unreachable or unusable. */
export async function fetchIpGeoFix(fallbackTimeZone: string): Promise<GpsFix | null> {
  try {
    const res = await fetch('https://get.geojs.io/v1/ip/geo.json', {
      signal: AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined,
    });
    if (!res.ok) return null;
    const geo = (await res.json()) as {
      latitude?: string | number;
      longitude?: string | number;
      city?: string;
      timezone?: string;
    };
    const lat = Math.round(Number(geo.latitude) * 10000) / 10000;
    const lng = Math.round(Number(geo.longitude) * 10000) / 10000;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const timeZone = geo.timezone || fallbackTimeZone;
    const cityName = geo.city ? `${geo.city}` : resolveOfflineCityName(lat, lng, timeZone);
    return { lat, lng, cityName, timeZone, source: 'ip' };
  } catch {
    return null;
  }
}

import type { GeoLocation } from '../../../types/dayrhythm';
import { getTimeZoneUtcOffsetHours } from '../../prayerEngine';
import { localNoon } from '../../prayer/localNoon';

const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation =>
  ({ id, nameAr: id, nameEn: id, lat, lng, timeZone, tzOffsetHours: 0 });

export const CAIRO = city('cairo', 30.0444, 31.2357, 'Africa/Cairo');
export const ALEXANDRIA = city('alexandria', 31.2001, 29.9187, 'Africa/Cairo');
export const RIYADH = city('riyadh', 24.7136, 46.6753, 'Asia/Riyadh');
export const LONDON = city('london', 51.5074, -0.1278, 'Europe/London');
export const OSLO = city('oslo', 59.9139, 10.7522, 'Europe/Oslo');
export const CAPE_TOWN = city('cape-town', -33.9249, 18.4241, 'Africa/Johannesburg');
export const SYDNEY = city('sydney', -33.8688, 151.2093, 'Australia/Sydney');
export const QUITO = city('quito', -0.1807, -78.4678, 'America/Guayaquil');
export const TROMSO = city('tromso', 69.6492, 18.9553, 'Europe/Oslo');
export const KIRITIMATI = city('kiritimati', 1.8721, -157.4278, 'Pacific/Kiritimati');

/** Latitudes where the sun rises and sets every day of the year. */
export const NORMAL_CITIES = [CAIRO, ALEXANDRIA, RIYADH, LONDON, OSLO, CAPE_TOWN, SYDNEY, QUITO, KIRITIMATI];

/** Every date from January 1 of `year`, leap day included. */
export function datesOf(year: number): string[] {
  const out: string[] = [];
  for (let ms = Date.UTC(year, 0, 1, 12); new Date(ms).getUTCFullYear() === year; ms += 86_400_000) {
    out.push(new Date(ms).toISOString().slice(0, 10));
  }
  return out;
}

const rad = Math.PI / 180;

/** Meeus low-precision sun (0.01 deg): declination in radians, equation of time in minutes. */
function sunAt(ms: number): { decl: number; eot: number } {
  const t = (ms / 86_400_000 + 2440587.5 - 2451545) / 36525;
  const l0 = 280.46646 + t * (36000.76983 + 0.0003032 * t);
  const m = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * rad;
  const e = 0.016708634 - t * 0.000042037;
  const c = Math.sin(m) * (1.914602 - 0.004817 * t) + Math.sin(2 * m) * 0.019993 + Math.sin(3 * m) * 0.000289;
  const omega = (125.04 - 1934.136 * t) * rad;
  const lambda = (l0 + c - 0.00569 - 0.00478 * Math.sin(omega)) * rad;
  const eps = (23.439291 - 0.0130042 * t + 0.00256 * Math.cos(omega)) * rad;
  const y = Math.tan(eps / 2) ** 2;
  const l = l0 * rad;
  const eot = 4 / rad * (y * Math.sin(2 * l) - 2 * e * Math.sin(m) + 4 * e * y * Math.sin(m) * Math.cos(2 * l)
    - 0.5 * y * y * Math.sin(4 * l) - 1.25 * e * e * Math.sin(2 * m));
  return { decl: Math.asin(Math.sin(eps) * Math.sin(lambda)), eot };
}

/**
 * Independent reference: local minute (unwrapped) when the sun reaches `altitudeDeg` before (-1) or after (+1)
 * noon, or passes the meridian (0). Solved at the event instant; null when it never gets there.
 */
export function referenceMinute(loc: GeoLocation, iso: string, side: -1 | 0 | 1, altitudeDeg = 0): number | null {
  const offset = getTimeZoneUtcOffsetHours(loc.timeZone, localNoon(iso, loc.timeZone)) * 60;
  const midnight = Date.parse(`${iso}T00:00:00Z`) - offset * 60_000;
  let min = 720;
  for (let i = 0; i < 6; i += 1) {
    const { decl, eot } = sunAt(midnight + min * 60_000);
    const noon = 720 - 4 * loc.lng - eot + offset;
    if (side === 0) { min = noon; continue; }
    const cos = (Math.sin(altitudeDeg * rad) - Math.sin(loc.lat * rad) * Math.sin(decl)) /
      (Math.cos(loc.lat * rad) * Math.cos(decl));
    if (Math.abs(cos) > 1) return null;
    min = noon + side * 4 * Math.acos(cos) / rad;
  }
  return min;
}

/** Standard (Shafi'i) Asr: the shadow is one object length longer than at noon. */
export function referenceAsrAltitude(loc: GeoLocation, iso: string): number {
  const offset = getTimeZoneUtcOffsetHours(loc.timeZone, localNoon(iso, loc.timeZone)) * 60;
  let altitude = 30;
  // The shadow depends on the sun at Asr itself, so the two are settled together.
  for (let i = 0; i < 4; i += 1) {
    const min = referenceMinute(loc, iso, 1, altitude) ?? 900;
    const { decl } = sunAt(Date.parse(`${iso}T00:00:00Z`) + (min - offset) * 60_000);
    altitude = Math.atan(1 / (1 + Math.tan(Math.abs(loc.lat * rad - decl)))) / rad;
  }
  return altitude;
}

/** Sun height at noon from the reference position. */
export function referenceNoonElevation(loc: GeoLocation, iso: string): number {
  const { decl } = sunAt(Date.parse(`${iso}T12:00:00Z`));
  return 90 - Math.abs(loc.lat - decl / rad);
}

/** Signed distance between two clock minutes, across midnight. */
export const clockDiff = (a: number, b: number): number => ((((a - b) % 1440) + 2160) % 1440) - 720;

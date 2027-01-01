/**
 * Which angles a place uses: the Egyptian General Authority of Survey by default, Umm al-Qura inside Saudi
 * Arabia, and a smooth move to the high-latitude rules further north and south.
 */
import type { GeoLocation } from '../../types/dayrhythm';
import { getSpecialFastDay } from './calendarMeta';

/** Coarse border, [lat, lng]. The sea side is pushed out so coastal towns stay inside. */
const SAUDI: ReadonlyArray<readonly [number, number]> = [
  [29.36, 34.93], [29.19, 36.07], [29.5, 36.5], [29.87, 36.76], [30.34, 37.5], [30.5, 38], [31.5, 37],
  [32.16, 39.2], [31.1, 42], [29.2, 44.72], [29.1, 46.55], [28.55, 47.7], [28.53, 48.45], [27, 49.75],
  [26.7, 50.15], [26.3, 50.25], [25.6, 50.25], [24.75, 50.75], [24.25, 51.6], [22.93, 52.58], [22.7, 55.2],
  [22, 55.67], [20, 55], [19, 52], [18.6, 49], [17.35, 47], [17.35, 44], [16.35, 42.65], [17.5, 41.6],
  [20, 40], [21.5, 38.8], [24, 37.65], [26, 36.2], [28, 34.65], [28.5, 34.72],
];

const inPolygon = (lat: number, lng: number): boolean =>
  SAUDI.reduce((inside, [aLat, aLng], i) => {
    const [bLat, bLng] = SAUDI[(i + 1) % SAUDI.length];
    const crosses = aLat > lat !== bLat > lat && lng < aLng + ((lat - aLat) / (bLat - aLat)) * (bLng - aLng);
    return crosses ? !inside : inside;
  }, false);

/** A named zone other than Riyadh's wins over the coarse border, so a neighbour never changes method. */
export const isInSaudiArabia = (location: GeoLocation): boolean =>
  (!location.timeZone || location.timeZone === 'Asia/Riyadh') && inPolygon(location.lat, location.lng);

export const UMM_AL_QURA_FAJR_ANGLE = 18.5;

/** Umm al-Qura's Isha is a fixed time after Maghrib, longer in Ramadan. */
export const ummAlQuraIshaGapMin = (dateIso: string): number =>
  getSpecialFastDay(dateIso)?.id === 'ramadan' ? 120 : 90;

const ramp = (x: number): number => Math.max(0, Math.min(1, x));

/** Egyptian angles up to 45 degrees of latitude, 18/17 from 48, and a straight line between. */
export function twilightAngles(lat: number): { fajr: number; isha: number } {
  const north = ramp((Math.abs(lat) - 45) / 3);
  return { fajr: 19.5 - 1.5 * north, isha: 17.5 - 0.5 * north };
}

/** How far (degrees) below the twilight angle the sun must go at midnight before the angle is used alone. */
const BLEND_DEG = 6;
/** The sun's largest tilt, so `90 - latitude - this` is the shallowest midnight of the year. */
const TILT_DEG = 23.44;

/**
 * The blend is only for latitudes whose summer comes close to losing the twilight. Where even the shallowest
 * midnight stays 2 degrees under the angle (everywhere below 45), the angle is used exactly as it is.
 */
const blendWidth = (lat: number, angle: number): number =>
  BLEND_DEG * ramp((angle + 3 - (90 - Math.abs(lat) - TILT_DEG)) / 3);

/**
 * Fajr or Isha in local hours. Where the sky barely gets dark enough the angle's own time slides towards solar
 * midnight, so it is mixed with the one-seventh-of-night time, which alone applies once the angle is never reached.
 */
export function twilightHour(
  angleHour: number | null, seventhHour: number, midnightDepression: number, angle: number, lat: number,
): number {
  if (angleHour === null) return seventhHour;
  const width = blendWidth(lat, angle);
  if (width === 0) return angleHour;
  const weight = ramp((midnightDepression - angle) / width);
  return seventhHour + weight * (angleHour - seventhHour);
}

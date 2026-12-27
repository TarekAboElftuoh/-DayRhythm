import type { TravelState } from '../types/dayrhythm';
import { getTimeZoneUtcOffsetHours, haversineDistanceKm } from '../engines/prayerEngine';

/** Marks a travel location that came from GPS (as opposed to a chosen destination). */
export const TRAVEL_GPS_LOCATION_ID = 'travel_gps';
const NEAR_HOME_KM = 5;

export interface GpsFix {
  lat: number;
  lng: number;
  cityName: string;
  timeZone: string;
  /** How the position was found; absent = GPS. */
  source?: 'gps' | 'ip' | 'zone';
}

export type GpsRoute = 'home' | 'travel' | 'skip';

type Coords = { lat: number; lng: number };

const distanceKm = (a: Coords, b: Coords): number =>
  haversineDistanceKm(
    { id: 'a', nameAr: '', nameEn: '', tzOffsetHours: 0, lat: a.lat, lng: a.lng },
    { id: 'b', nameAr: '', nameEn: '', tzOffsetHours: 0, lat: b.lat, lng: b.lng }
  );

/**
 * Where a position may be written. While travelling, home is never touched.
 * `precise` = a mobile GPS fix; IP/desktop positions never move the trip.
 */
export function routeGpsFix(travel: TravelState, home: Coords, fix: Coords, precise: boolean): GpsRoute {
  if (!travel.active) return 'home';
  if (!precise) return 'skip';
  // Still at home with a destination picked ahead of time: keep the destination.
  if (travel.location.id !== TRAVEL_GPS_LOCATION_ID && distanceKm(home, fix) <= NEAR_HOME_KM) return 'skip';
  return 'travel';
}

export function travelWithGpsFix(travel: TravelState, fix: GpsFix, home: Coords): TravelState {
  return {
    ...travel,
    location: {
      id: TRAVEL_GPS_LOCATION_ID,
      nameAr: fix.cityName,
      nameEn: fix.cityName,
      lat: fix.lat,
      lng: fix.lng,
      tzOffsetHours: getTimeZoneUtcOffsetHours(fix.timeZone),
      timeZone: fix.timeZone,
    },
    distanceKm: Math.round(distanceKm(home, fix)),
    updatedAt: Date.now(),
  };
}

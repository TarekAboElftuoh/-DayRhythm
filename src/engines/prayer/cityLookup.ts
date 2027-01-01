import { browserTimeZone } from './browserTimeZone';
import { isInSaudiArabia } from './prayerMethod';
import { haversineDistanceKm, OFFLINE_CITY_CATALOG, PRESET_LOCATIONS } from './locations';

export interface CityMatch {
  nameAr: string;
  lat: number;
  lng: number;
  timeZone: string;
}

const COUNTRY_TIME_ZONES: Record<string, string> = {
  'السعودية': 'Asia/Riyadh', 'الإمارات': 'Asia/Dubai', 'قطر': 'Asia/Qatar', 'الأردن': 'Asia/Amman',
  'البحرين': 'Asia/Bahrain', 'عُمان': 'Asia/Muscat', 'المغرب': 'Africa/Casablanca', 'تركيا': 'Europe/Istanbul',
  'ألمانيا': 'Europe/Berlin', 'المملكة المتحدة': 'Europe/London', 'فرنسا': 'Europe/Paris',
  'الولايات المتحدة': 'America/New_York', 'الكويت': 'Asia/Kuwait', 'تونس': 'Africa/Tunis', 'الجزائر': 'Africa/Algiers',
};

const isInEgypt = (lat: number, lng: number): boolean => lat >= 22 && lat <= 31.7 && lng >= 24.7 && lng <= 36.9;

/** Country suffix first, then Egypt's bounding box (governorate suffixes), else the device zone. */
export const catalogTimeZone = (city: { nameAr: string; lat: number; lng: number }): string =>
  COUNTRY_TIME_ZONES[city.nameAr.split('·').pop()!.trim()] ??
  (isInEgypt(city.lat, city.lng) ? 'Africa/Cairo' : browserTimeZone());

const allCities = (): CityMatch[] =>
  OFFLINE_CITY_CATALOG.map((c) => ({ ...c, timeZone: catalogTimeZone(c) }));

const normalize = (s: string): string =>
  s.split(/[·,،(\-–]/)[0]
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^مدينه /, '');

/** Offline destination lookup by Arabic or (preset) English city name. */
export function findCityByName(name: string): CityMatch | null {
  const q = normalize(name);
  if (!q) return null;
  const entries: Array<{ keys: string[]; city: CityMatch }> = [
    ...PRESET_LOCATIONS.map((l) => ({
      keys: [normalize(l.nameAr), normalize(l.nameEn)],
      city: { nameAr: l.nameAr, lat: l.lat, lng: l.lng, timeZone: l.timeZone ?? browserTimeZone() },
    })),
    ...allCities().map((city) => ({ keys: [normalize(city.nameAr)], city })),
  ];
  const exact = entries.find((e) => e.keys.includes(q));
  const prefix = exact ?? (q.length >= 3 ? entries.find((e) => e.keys.some((k) => k.startsWith(`${q} `))) : undefined);
  return prefix?.city ?? null;
}

/** Towns beside a border, where the nearest big city is across it. */
const BORDER_POINTS: ReadonlyArray<readonly [number, number, string]> = [
  [33.8938, 35.5018, 'Asia/Beirut'], [31.7683, 35.2137, 'Asia/Jerusalem'], [31.5017, 34.4668, 'Asia/Gaza'], [33.5138, 36.2765, 'Asia/Damascus'],
  [50.9513, 1.8587, 'Europe/Paris'], [50.6292, 3.0573, 'Europe/Paris'], [51.1279, 1.3134, 'Europe/London'],
  [29.5577, 34.9519, 'Asia/Jerusalem'], [29.5321, 35.0063, 'Asia/Amman'],
  [29.492, 34.897, 'Africa/Cairo'], [31.2833, 34.2333, 'Africa/Cairo'], [28.9716, 34.6536, 'Africa/Cairo'], [31.5525, 25.1628, 'Africa/Cairo'],
];

/** A border point only speaks for its own surroundings. */
const BORDER_REACH_KM = 120;

/** Time zone of the closest known city, or null when nothing is near enough to trust. */
export function nearestCityTimeZone(lat: number, lng: number, maxKm = 300): string | null {
  const point = (p: { lat: number; lng: number }) => ({ id: '', nameAr: '', nameEn: '', tzOffsetHours: 0, lat: p.lat, lng: p.lng });
  let best: { timeZone: string; km: number } | null = null;
  // Inside Saudi Arabia the border itself answers: a neighbour's city is often the nearest one.
  if (isInSaudiArabia({ id: '', nameAr: '', nameEn: '', tzOffsetHours: 3, lat, lng })) return 'Asia/Riyadh';
  const border = BORDER_POINTS.map(([cLat, cLng, timeZone]) => ({ lat: cLat, lng: cLng, timeZone }))
    .filter((p) => haversineDistanceKm(point({ lat, lng }), point(p)) <= BORDER_REACH_KM);
  const candidates = [...allCities(), ...border];
  for (const city of candidates) {
    const km = haversineDistanceKm(point({ lat, lng }), point(city));
    if (!best || km < best.km) best = { timeZone: city.timeZone, km };
  }
  return best && best.km <= maxKm ? best.timeZone : null;
}

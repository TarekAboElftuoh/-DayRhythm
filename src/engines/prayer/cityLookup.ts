import { DEFAULT_TZ } from './defaultTimeZone';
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

// Everything else in the catalog is Egyptian (governorate suffixes).
const catalogTimeZone = (nameAr: string): string =>
  COUNTRY_TIME_ZONES[nameAr.split('·').pop()!.trim()] ?? DEFAULT_TZ;

const allCities = (): CityMatch[] =>
  OFFLINE_CITY_CATALOG.map((c) => ({ ...c, timeZone: catalogTimeZone(c.nameAr) }));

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
      city: { nameAr: l.nameAr, lat: l.lat, lng: l.lng, timeZone: l.timeZone ?? DEFAULT_TZ },
    })),
    ...allCities().map((city) => ({ keys: [normalize(city.nameAr)], city })),
  ];
  const exact = entries.find((e) => e.keys.includes(q));
  const prefix = exact ?? (q.length >= 3 ? entries.find((e) => e.keys.some((k) => k.startsWith(`${q} `))) : undefined);
  return prefix?.city ?? null;
}

/** Time zone of the closest known city, or null when nothing is near enough to trust. */
export function nearestCityTimeZone(lat: number, lng: number, maxKm = 300): string | null {
  const point = (p: { lat: number; lng: number }) => ({ id: '', nameAr: '', nameEn: '', tzOffsetHours: 0, lat: p.lat, lng: p.lng });
  let best: { timeZone: string; km: number } | null = null;
  for (const city of allCities()) {
    const km = haversineDistanceKm(point({ lat, lng }), point(city));
    if (!best || km < best.km) best = { timeZone: city.timeZone, km };
  }
  return best && best.km <= maxKm ? best.timeZone : null;
}

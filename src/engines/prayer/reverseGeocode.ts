import { getAndroidBridge, getBridgeWindow } from '../../services/nativeBridgeTypes';

const MIN_REFETCH_M = 500;
const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse';

export interface NominatimAddress {
  village?: string;
  hamlet?: string;
  town?: string;
  suburb?: string;
  neighbourhood?: string;
  county?: string;
  state?: string;
}

const clean = (v?: string | null): string => (v || '').trim();
const join = (name: string, region: string): string =>
  (name && region && name !== region ? `${name} · ${region}` : name || region).slice(0, 95);

/** Rural-first: village -> hamlet -> town -> suburb -> neighbourhood, + county/state context. */
export function pickNominatimName(a?: NominatimAddress | null): string {
  if (!a) return '';
  const name = clean(a.village) || clean(a.hamlet) || clean(a.town) || clean(a.suburb) || clean(a.neighbourhood);
  return name ? join(name, clean(a.county) || clean(a.state)) : '';
}

export interface BigDataCloudReply {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
  countryName?: string;
}

/** `locality` (finer) always before `city`. */
export function pickBigDataCloudName(d: BigDataCloudReply): string {
  const name = clean(d.locality) || clean(d.city);
  return join(name, clean(d.principalSubdivision) || clean(d.countryName));
}

let cache: { lat: number; lng: number; name: string } | null = null;

function metersBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180;
  const x = (bLng - aLng) * r * Math.cos(((aLat + bLat) / 2) * r);
  const y = (bLat - aLat) * r;
  return Math.sqrt(x * x + y * y) * 6371000;
}

export function resetReverseGeocodeCache(): void {
  cache = null;
}

async function fetchJson<T>(url: string, ms: number): Promise<T | null> {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(id);
  }
}

function nativeGeocode(lat: number, lng: number): Promise<string> {
  const bridge = getAndroidBridge();
  const win = getBridgeWindow();
  if (!bridge?.reverseGeocodeNative || !win) return Promise.resolve('');
  return new Promise((resolve) => {
    const prev = win.__onNativeGeocodeResult;
    const done = (label: string) => {
      clearTimeout(timer);
      win.__onNativeGeocodeResult = prev;
      resolve(label);
    };
    const timer = setTimeout(() => done(''), 4000);
    win.__onNativeGeocodeResult = (json: string) => {
      try {
        const r = JSON.parse(json) as { ok?: boolean; label?: string | null };
        done(r.ok ? clean(r.label) : '');
      } catch {
        done('');
      }
    };
    try {
      bridge.reverseGeocodeNative!(lat, lng);
    } catch {
      done('');
    }
  });
}

export async function reverseGeocodeCityName(lat: number, lng: number, fallbackName: string): Promise<string> {
  if (cache && metersBetween(cache.lat, cache.lng, lat, lng) < MIN_REFETCH_M) return cache.name;
  const rLat = Math.round(lat * 1e4) / 1e4;
  const rLng = Math.round(lng * 1e4) / 1e4;
  const remember = (name: string) => {
    cache = { lat: rLat, lng: rLng, name };
    return name;
  };
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;

  if (online) {
    const osm = await fetchJson<{ address?: NominatimAddress }>(
      `${NOMINATIM}?lat=${rLat}&lon=${rLng}&zoom=18&addressdetails=1&format=jsonv2&accept-language=ar`,
      4500
    );
    const name = pickNominatimName(osm?.address);
    if (name) return remember(name);
  }

  const native = await nativeGeocode(rLat, rLng);
  if (native) return remember(native);

  if (online) {
    const bdc = await fetchJson<BigDataCloudReply>(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${rLat}&longitude=${rLng}&localityLanguage=ar`,
      3500
    );
    const name = bdc ? pickBigDataCloudName(bdc) : '';
    if (name) return remember(name);
  }
  return fallbackName;
}

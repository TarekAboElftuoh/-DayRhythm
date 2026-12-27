import type { GroundingPlace } from '../../types/dayrhythm';

export const PLACES_REQUEST_TIMEOUT_MS = 5_000;
export const PLACES_TOTAL_TIMEOUT_MS = 9_000;
const OVERPASS_RADII_METERS = [500, 1500] as const;
const OVERPASS_RESULT_LIMIT = 100;

export type RankedGroundingPlace = GroundingPlace & { distanceMeters: number };

export function toAbortError(signal?: AbortSignal): DOMException {
  if (signal?.reason instanceof DOMException && signal.reason.name === 'AbortError') {
    return signal.reason;
  }
  return new DOMException('Aborted', 'AbortError');
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(a)));
}

function formatMetersWalk(distanceMeters: number, address?: string): string {
  const walkMin = Math.max(1, Math.round(distanceMeters / 80));
  const walkLabel =
    walkMin === 1 ? 'دقيقة مشي' : walkMin <= 10 ? `${walkMin} دقائق مشي` : `${walkMin} دقيقة مشي`;
  return `${distanceMeters} متر · ${walkLabel}${address ? ` · ${address}` : ''}`;
}

function toRankedPlace(title: string, pLat: number, pLng: number, dist: number, addr: string): RankedGroundingPlace {
  return {
    title,
    uri: `https://www.google.com/maps/search/?api=1&query=${pLat.toFixed(6)},${pLng.toFixed(6)}`,
    snippets: [formatMetersWalk(dist, addr)],
    distanceMeters: dist,
  };
}

type FetchJsonResult<T> = { ok: true; data: T } | { ok: false };

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  userSignal: AbortSignal | undefined,
  deadlineAt: number
): Promise<FetchJsonResult<T>> {
  if (userSignal?.aborted) throw toAbortError(userSignal);
  const remaining = deadlineAt - Date.now();
  if (remaining <= 0) return { ok: false };

  const timeoutMs = Math.min(PLACES_REQUEST_TIMEOUT_MS, remaining);
  const reqController = new AbortController();
  const onUserAbort = () => reqController.abort(toAbortError(userSignal));
  userSignal?.addEventListener('abort', onUserAbort, { once: true });
  const timer = setTimeout(() => reqController.abort(new Error('timeout')), timeoutMs);

  const abortPromise = new Promise<never>((_, reject) => {
    reqController.signal.addEventListener(
      'abort',
      () => reject(userSignal?.aborted ? toAbortError(userSignal) : new Error('timeout')),
      { once: true }
    );
  });

  const reqPromise = fetch(url, { ...init, signal: reqController.signal }).then(async (res) => {
    if (!res.ok) return { ok: false as const };
    return { ok: true as const, data: (await res.json()) as T };
  });
  reqPromise.catch(() => undefined);

  try {
    return await Promise.race([reqPromise, abortPromise]);
  } catch {
    if (userSignal?.aborted) throw toAbortError(userSignal);
    return { ok: false };
  } finally {
    clearTimeout(timer);
    userSignal?.removeEventListener('abort', onUserAbort);
  }
}

interface OverpassResponse {
  elements?: Array<{
    lat?: number;
    lon?: number;
    center?: { lat?: number; lon?: number };
    tags?: Record<string, string>;
  }>;
}

function resolveOverpassTagFilter(query: string, isMosqueQuery: boolean): string | null {
  if (isMosqueQuery) return '["amenity"="place_of_worship"]["religion"="muslim"]';
  if (/(صيدلية|pharmacy)/i.test(query)) return '["amenity"="pharmacy"]';
  if (/(مستشفى|hospital|clinic)/i.test(query)) return '["amenity"~"^(hospital|clinic)$"]';
  if (/(مطعم|restaurant)/i.test(query)) return '["amenity"="restaurant"]';
  if (/(كافيه|cafe|coffee)/i.test(query)) return '["amenity"="cafe"]';
  if (/(سوبر ماركت|supermarket)/i.test(query)) return '["shop"="supermarket"]';
  if (/(بنزين)/i.test(query)) return '["amenity"="fuel"]';
  return null;
}

async function queryOverpass(
  query: string, lat: number, lng: number, userSignal: AbortSignal | undefined, deadlineAt: number
): Promise<RankedGroundingPlace[]> {
  const isMosqueQuery = /(مسجد|مساجد|جامع|جوامع|زاوية|صلاة|الجماعة|mosque)/i.test(query);
  const tagFilter = resolveOverpassTagFilter(query, isMosqueQuery);
  if (!tagFilter) return [];

  for (const radiusMeters of OVERPASS_RADII_METERS) {
    if (userSignal?.aborted) throw toAbortError(userSignal);
    if (deadlineAt - Date.now() <= 0) break;
    const ql = `[out:json][timeout:4];(nwr${tagFilter}(around:${radiusMeters},${lat.toFixed(6)},${lng.toFixed(6)}););out center tags ${OVERPASS_RESULT_LIMIT};`;
    const res = await fetchJsonWithTimeout<OverpassResponse>(
      'https://overpass-api.de/api/interpreter',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: `data=${encodeURIComponent(ql)}`,
      },
      userSignal,
      deadlineAt
    );
    if (!res.ok) break;
    const elements = Array.isArray(res.data?.elements) ? res.data.elements : [];
    if (elements.length === 0) continue;

    const dedup = new Map<string, RankedGroundingPlace>();
    for (const el of elements) {
      const pLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
      const pLng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
      if (typeof pLat !== 'number' || typeof pLng !== 'number') continue;
      const tags = el.tags ?? {};
      const title = (tags['name:ar'] || tags.name || tags['name:en'] || (isMosqueQuery ? 'مسجد قريب' : query)).trim();
      const dist = haversineMeters(lat, lng, pLat, pLng);
      const addr = [tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter(Boolean).join('، ');
      const key = `${title.toLowerCase()}@${pLat.toFixed(4)},${pLng.toFixed(4)}`;
      const prev = dedup.get(key);
      if (prev && prev.distanceMeters <= dist) continue;
      dedup.set(key, toRankedPlace(title, pLat, pLng, dist, addr));
    }
    const sorted = Array.from(dedup.values()).sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, 7);
    if (sorted.length > 0) return sorted;
  }
  return [];
}

interface PhotonResponse {
  features?: Array<{
    geometry?: { coordinates?: [number, number] };
    properties?: { name?: string; street?: string; city?: string; state?: string };
  }>;
}
type NominatimItem = { name?: string; display_name?: string; lat?: string; lon?: string };

async function queryNearbyBox(
  query: string, lat: number, lng: number, delta: number, maxDistMeters: number,
  userSignal: AbortSignal | undefined, deadlineAt: number
): Promise<RankedGroundingPlace[]> {
  if (userSignal?.aborted) throw toAbortError(userSignal);
  if (deadlineAt - Date.now() <= 0) return [];

  const viewbox = `${(lng - delta).toFixed(4)},${(lat + delta).toFixed(4)},${(lng + delta).toFixed(4)},${(lat - delta).toFixed(4)}`;
  const [photonRes, nomRes] = await Promise.allSettled([
    fetchJsonWithTimeout<PhotonResponse>(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${lat}&lon=${lng}&limit=10`,
      {}, userSignal, deadlineAt
    ),
    fetchJsonWithTimeout<NominatimItem[]>(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=10&viewbox=${viewbox}&bounded=1&accept-language=ar`,
      {}, userSignal, deadlineAt
    ),
  ]);
  if (userSignal?.aborted) throw toAbortError(userSignal);

  const raw: Array<{ title: string; lat: number; lng: number; address: string }> = [];
  if (photonRes.status === 'fulfilled' && photonRes.value.ok && Array.isArray(photonRes.value.data?.features)) {
    for (const f of photonRes.value.data.features) {
      const name = (f.properties?.name || '').trim();
      const coords = f.geometry?.coordinates;
      if (!name || !coords) continue;
      const addr = [f.properties?.street, f.properties?.city, f.properties?.state].filter(Boolean).join('، ');
      raw.push({ title: name, lat: coords[1], lng: coords[0], address: addr });
    }
  }
  if (nomRes.status === 'fulfilled' && nomRes.value.ok && Array.isArray(nomRes.value.data)) {
    for (const item of nomRes.value.data) {
      const pLat = Number(item.lat);
      const pLng = Number(item.lon);
      const title = (item.name || item.display_name?.split(',')[0] || '').trim();
      if (!title || Number.isNaN(pLat) || Number.isNaN(pLng)) continue;
      raw.push({ title, lat: pLat, lng: pLng, address: String(item.display_name ?? '').slice(0, 120) });
    }
  }

  const dedup = new Map<string, RankedGroundingPlace>();
  for (const p of raw) {
    const dist = haversineMeters(lat, lng, p.lat, p.lng);
    if (dist > maxDistMeters) continue;
    const key = p.title.toLowerCase().replace(/\s+/g, ' ');
    const prev = dedup.get(key);
    if (prev && prev.distanceMeters <= dist) continue;
    dedup.set(key, toRankedPlace(p.title, p.lat, p.lng, dist, p.address));
  }
  return Array.from(dedup.values()).sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, 7);
}

export async function lookupNearbyPlaces(params: {
  query: string;
  lat: number;
  lng: number;
  signal?: AbortSignal;
}): Promise<RankedGroundingPlace[]> {
  const { query, lat, lng, signal } = params;
  if (signal?.aborted) throw toAbortError(signal);

  const deadlineAt = Date.now() + PLACES_TOTAL_TIMEOUT_MS;
  let places = await queryOverpass(query, lat, lng, signal, deadlineAt);
  for (const [delta, maxDist] of [[0.005, 500], [0.015, 1500], [0.05, 5000]] as const) {
    if (places.length > 0) break;
    places = await queryNearbyBox(query, lat, lng, delta, maxDist, signal, deadlineAt);
  }
  if (signal?.aborted) throw toAbortError(signal);
  return places;
}

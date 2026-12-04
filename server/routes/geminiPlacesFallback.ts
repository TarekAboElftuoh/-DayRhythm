function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function extractPlaceSearchKeyword(query: string): { ar: string; en: string } {
  const q = query.trim();
  if (/(مسجد|مساجد|جامع|جوامع|زاوية|صلاة|الجماعة|mosque)/i.test(q)) return { ar: 'مسجد', en: 'mosque' };
  if (/(صيدلية|صيدليات|دواء|علاج|pharmacy)/i.test(q)) return { ar: 'صيدلية', en: 'pharmacy' };
  if (/(مستشفى|مستشفيات|عيادة|طوارئ|دكتور|hospital|clinic)/i.test(q)) return { ar: 'مستشفى', en: 'hospital' };
  if (/(مطعم|مطاعم|أكل|وجبات|طعام|استراحة|restaurant)/i.test(q)) return { ar: 'مطعم', en: 'restaurant' };
  if (/(كافيه|قهوة|مقهى|cafe|coffee)/i.test(q)) return { ar: 'كافيه', en: 'cafe' };
  if (/(سوبر ماركت|ماركت|بقالة|supermarket)/i.test(q)) return { ar: 'سوبر ماركت', en: 'supermarket' };
  if (/(بنزين|وقود|محطة|fuel|gas)/i.test(q)) return { ar: 'محطة بنزين', en: 'fuel' };
  if (/(جيم|نادي|رياضة|gym)/i.test(q)) return { ar: 'جيم', en: 'gym' };
  if (/(بنك|صراف|atm|bank)/i.test(q)) return { ar: 'بنك', en: 'bank' };
  const cleaned = q
    .replace(/(أقرب|اقرب|في|بالقرب|من|موقعي|الحالي|المفتوحة|الآن|الان|طريقي)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { ar: cleaned || q, en: cleaned || q };
}

export function isNearestPlaceQuery(query: string): boolean {
  return /(أقرب|اقرب|قريب|بالقرب|حولي|جنبي|مشي|مشياً|nearest|nearby|closest|مسجد|جامع|زاوية|mosque)/i.test(
    query
  );
}

function formatMetersWalkSnippet(distanceMeters: number, address?: string): string {
  const walkMin = Math.max(1, Math.round(distanceMeters / 80));
  const walkLabel =
    walkMin === 1 ? 'دقيقة مشي' : walkMin <= 10 ? `${walkMin} دقائق مشي` : `${walkMin} دقيقة مشي`;
  return `${distanceMeters} متر · ${walkLabel}${address ? ` · ${address}` : ''}`;
}

function resolveOverpassTagFilter(query: string): string | null {
  const q = query.trim();
  if (/(مسجد|مساجد|جامع|جوامع|زاوية|صلاة|الجماعة|mosque)/i.test(q)) {
    return '["amenity"="place_of_worship"]["religion"="muslim"]';
  }
  if (/(صيدلية|صيدليات|دواء|علاج|pharmacy)/i.test(q)) return '["amenity"="pharmacy"]';
  if (/(مستشفى|مستشفيات|عيادة|طوارئ|دكتور|hospital|clinic)/i.test(q)) {
    return '["amenity"~"^(hospital|clinic)$"]';
  }
  if (/(مطعم|مطاعم|أكل|وجبات|طعام|استراحة|restaurant)/i.test(q)) return '["amenity"="restaurant"]';
  if (/(كافيه|قهوة|مقهى|cafe|coffee)/i.test(q)) return '["amenity"="cafe"]';
  if (/(سوبر ماركت|ماركت|بقالة|supermarket)/i.test(q)) return '["shop"="supermarket"]';
  if (/(بنزين|وقود|محطة|fuel|gas)/i.test(q)) return '["amenity"="fuel"]';
  if (/(جيم|نادي|رياضة|gym)/i.test(q)) return '["leisure"="fitness_centre"]';
  if (/(بنك|صراف|atm|bank)/i.test(q)) return '["amenity"~"^(bank|atm)$"]';
  return null;
}

async function fetchOverpassNearbyPlaces(
  query: string,
  lat: number,
  lng: number,
  fallbackTitle: string
): Promise<Array<{ title: string; uri: string; snippets: string[]; distanceMeters: number }>> {
  const tagFilter = resolveOverpassTagFilter(query);
  if (!tagFilter) return [];

  const radii = [350, 500, 1000, 1500];
  for (const radiusMeters of radii) {
    const ql = `[out:json][timeout:4];(nwr${tagFilter}(around:${radiusMeters},${lat.toFixed(6)},${lng.toFixed(6)}););out center tags 15;`;
    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'User-Agent': 'DayRhythmApp/1.0',
        },
        body: `data=${encodeURIComponent(ql)}`,
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        elements?: Array<{
          lat?: number;
          lon?: number;
          center?: { lat?: number; lon?: number };
          tags?: Record<string, string>;
        }>;
      };
      const elements = Array.isArray(data.elements) ? data.elements : [];
      if (elements.length === 0) continue;

      const dedup = new Map<
        string,
        { title: string; uri: string; snippets: string[]; distanceMeters: number }
      >();
      for (const el of elements) {
        const pLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
        const pLng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
        if (typeof pLat !== 'number' || typeof pLng !== 'number') continue;
        const tags = el.tags ?? {};
        const title = (tags['name:ar'] || tags.name || tags['name:en'] || fallbackTitle).trim();
        const distanceMeters = Math.round(haversineKm(lat, lng, pLat, pLng) * 1000);
        const address = [tags['addr:street'], tags['addr:suburb'], tags['addr:city']]
          .filter(Boolean)
          .join('، ');
        const key = `${title.toLowerCase()}@${pLat.toFixed(4)},${pLng.toFixed(4)}`;
        const existing = dedup.get(key);
        if (existing && existing.distanceMeters <= distanceMeters) continue;
        dedup.set(key, {
          title,
          uri: `https://www.google.com/maps/search/?api=1&query=${pLat.toFixed(6)},${pLng.toFixed(6)}`,
          snippets: [formatMetersWalkSnippet(distanceMeters, address)],
          distanceMeters,
        });
      }

      const sorted = Array.from(dedup.values())
        .sort((a, b) => a.distanceMeters - b.distanceMeters)
        .slice(0, 7);
      if (sorted.length > 0) return sorted;
    } catch {
      // Try next radius or fall through to Photon/Nominatim
    }
  }
  return [];
}

export async function fetchLiveNearbyPlaces(
  query: string,
  lat: number,
  lng: number
): Promise<Array<{ title: string; uri: string; snippets: string[]; distanceMeters: number }>> {
  const kw = extractPlaceSearchKeyword(query);

  if (isNearestPlaceQuery(query)) {
    const overpassPlaces = await fetchOverpassNearbyPlaces(query, lat, lng, kw.ar);
    if (overpassPlaces.length > 0) {
      return overpassPlaces;
    }
  }

  const queryDeltaBox = async (delta: number, maxDistMeters: number) => {
    const viewbox = `${(lng - delta).toFixed(4)},${(lat + delta).toFixed(4)},${(lng + delta).toFixed(4)},${(lat - delta).toFixed(4)}`;

    const [photonRes, nomArRes, nomEnRes] = await Promise.allSettled([
      fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(kw.ar)}&lat=${lat}&lon=${lng}&limit=12`,
        {
          headers: { 'User-Agent': 'DayRhythmApp/1.0' },
          signal: AbortSignal.timeout(4500),
        }
      ).then((r) => (r.ok ? r.json() : null)),
      fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(kw.ar)}&format=json&limit=10&viewbox=${viewbox}&bounded=1&accept-language=ar`,
        {
          headers: { 'User-Agent': 'DayRhythmApp/1.0' },
          signal: AbortSignal.timeout(4500),
        }
      ).then((r) => (r.ok ? r.json() : null)),
      fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(kw.en)}&format=json&limit=10&viewbox=${viewbox}&bounded=1&accept-language=ar`,
        {
          headers: { 'User-Agent': 'DayRhythmApp/1.0' },
          signal: AbortSignal.timeout(4500),
        }
      ).then((r) => (r.ok ? r.json() : null)),
    ]);

    const rawPlaces: Array<{ title: string; lat: number; lng: number; address: string }> = [];

    if (photonRes.status === 'fulfilled' && photonRes.value?.features) {
      for (const feat of photonRes.value.features as Array<{
        properties?: { name?: string; street?: string; city?: string; state?: string };
        geometry?: { coordinates?: [number, number] };
      }>) {
        const coords = feat.geometry?.coordinates;
        const name = (feat.properties?.name || '').trim();
        if (!coords || !name) continue;
        const [pLng, pLat] = coords;
        const address = [feat.properties?.street, feat.properties?.city, feat.properties?.state]
          .filter(Boolean)
          .join('، ');
        rawPlaces.push({ title: name, lat: pLat, lng: pLng, address });
      }
    }

    for (const nomSettled of [nomArRes, nomEnRes]) {
      if (nomSettled.status === 'fulfilled' && Array.isArray(nomSettled.value)) {
        for (const item of nomSettled.value as Array<{
          name?: string;
          display_name?: string;
          lat?: string;
          lon?: string;
        }>) {
          const pLat = Number(item.lat);
          const pLng = Number(item.lon);
          const title = (item.name || item.display_name?.split(',')[0] || '').trim();
          if (!title || Number.isNaN(pLat) || Number.isNaN(pLng)) continue;
          rawPlaces.push({
            title,
            lat: pLat,
            lng: pLng,
            address: String(item.display_name ?? '').slice(0, 140),
          });
        }
      }
    }

    const dedup = new Map<
      string,
      { title: string; uri: string; snippets: string[]; distanceMeters: number }
    >();
    for (const p of rawPlaces) {
      const distanceMeters = Math.round(haversineKm(lat, lng, p.lat, p.lng) * 1000);
      if (distanceMeters > maxDistMeters) continue;
      const key = p.title.toLowerCase().replace(/\s+/g, ' ');
      const existing = dedup.get(key);
      if (existing && existing.distanceMeters <= distanceMeters) continue;
      dedup.set(key, {
        title: p.title,
        uri: `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`,
        snippets: [formatMetersWalkSnippet(distanceMeters, p.address)],
        distanceMeters,
      });
    }

    return Array.from(dedup.values())
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 7);
  };

  // Tight 500m walking-radius box first, then 1.5km; expand only if empty
  let sorted = await queryDeltaBox(0.005, 500);
  if (sorted.length === 0) {
    sorted = await queryDeltaBox(0.015, 1500);
  }
  if (sorted.length === 0) {
    sorted = await queryDeltaBox(0.05, 5000);
  }

  return sorted;
}

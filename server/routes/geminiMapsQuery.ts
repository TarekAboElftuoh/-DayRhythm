import { getGeminiClient } from '../config';
import { GeminiTtlLruCache } from './geminiShared';
import {
  GROUNDING_MODEL,
  GroundingIO,
  GroundingInput,
  MapsChunk,
  MapsPlace,
  MapsResult,
  buildGeoCacheKey,
  buildMemLines,
} from './geminiGroundingShared';
import { fetchLiveNearbyPlaces, isNearestPlaceQuery } from './geminiPlacesFallback';

interface CachedMapsValue {
  text: string;
  places: MapsPlace[];
  memoriesAppliedCount: number;
  model: string;
}

const mapsResponseCache = new GeminiTtlLruCache<CachedMapsValue>(80, 15 * 60_000);

function buildMapsCacheKey(
  query: string,
  lat: number,
  lng: number,
  memories?: Array<{ ruleText: string; category?: string }>,
  constitutionBrief?: string
): string {
  return buildGeoCacheKey(['maps_v1'], query, lat, lng, 3, memories, constitutionBrief);
}

// Stream mode dedupes grounding URIs (as before); JSON mode keeps every chunk (as before).
function collectMapsPlaces(chunks: MapsChunk[], dedupe: boolean): MapsPlace[] {
  const seen = new Set<string>();
  const places: MapsPlace[] = [];
  for (const c of chunks) {
    const uri = c.maps?.uri;
    if (!uri) continue;
    if (dedupe) {
      if (seen.has(uri)) continue;
      seen.add(uri);
    }
    places.push({
      title: c.maps?.title ?? 'مكان على الخريطة',
      uri,
      snippets:
        c.maps?.placeAnswerSources?.reviewSnippets
          ?.map(
            (s) =>
              (s as { review?: string; text?: string; content?: string }).review ??
              (s as { text?: string }).text ??
              ''
          )
          .filter(Boolean) ?? [],
    });
  }
  return places;
}

export async function runMapsQuery(
  query: string,
  input: GroundingInput,
  startedAt: number,
  io: GroundingIO
): Promise<MapsResult> {
  const { lat, lng, memories, constitutionBrief, bypassCache } = input;
  const latitude = typeof lat === 'number' ? lat : 31.1953;
  const longitude = typeof lng === 'number' ? lng : 31.5212;
  const memoriesAppliedCount = Array.isArray(memories) ? memories.length : 0;
  const cacheKey = buildMapsCacheKey(query, latitude, longitude, memories, constitutionBrief);

  if (!bypassCache) {
    const cached = mapsResponseCache.get(cacheKey);
    if (cached) {
      io.emit({ type: 'delta', text: cached.text });
      return {
        text: cached.text,
        places: cached.places,
        latencyMs: Math.max(1, Date.now() - startedAt),
        memoriesAppliedCount: cached.memoriesAppliedCount,
        model: cached.model,
        cached: true,
      };
    }
  }

  io.emit({ type: 'status', text: 'جارٍ البحث في الخرائط حول موقعك...' });

  const memLines = buildMemLines(memories);
  const ai = getGeminiClient();

  // 1) Native Gemini Google Maps grounding (skipped for nearest/Overpass queries)
  if (!isNearestPlaceQuery(query)) {
    try {
      const nativeConfig = {
        systemInstruction: `أجب بالعربية بوضوح واختصار واذكر أقرب الأماكن والمساجد والخدمات بدقة بناءً على خرائط جوجل، بنظام 12 ساعة (ص/م). الأولوية القصوى حصرياً للأقرب مسافةً ضمن نطاق المشي (300–500 متر أولاً، وضع المشي walking mode، rankPreference: 'DISTANCE') ولا تفضّل المساجد الأكبر أو الأشهر إذا كانت أبعد مسافةً — مرتبةً من الأقرب فالأقرب مع تقدير مدة المشي بالدقائق والمسافة من موقع المستخدم الحالي (${latitude.toFixed(5)}, ${longitude.toFixed(5)}). Strictly prioritize walking distance (rankPreference: 'DISTANCE', 300m–500m initial radius, walking mode) and pick the closest walkable mosque rather than larger/farther ones.${constitutionBrief ? `\n${constitutionBrief.slice(0, 500)}` : ''}${memLines}`,
        tools: [{ googleMaps: {} }],
        toolConfig: {
          retrievalConfig: {
            latLng: { latitude, longitude },
          },
        },
      };

      let nativeText = '';
      let nativeChunks: MapsChunk[] = [];
      if (io.stream) {
        const stream = await ai.models.generateContentStream({
          model: GROUNDING_MODEL,
          contents: query,
          config: nativeConfig,
        });
        for await (const chunk of stream) {
          if (io.isAborted()) break;
          const delta = chunk.text ?? '';
          if (delta) {
            nativeText += delta;
            io.emit({ type: 'delta', text: delta });
          }
          nativeChunks.push(...(chunk.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []));
        }
      } else {
        const response = await ai.models.generateContent({
          model: GROUNDING_MODEL,
          contents: query,
          config: nativeConfig,
        });
        nativeText = response.text ?? '';
        nativeChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      }

      const nativeFinal = nativeText.trim();
      if (nativeFinal) {
        const places = collectMapsPlaces(nativeChunks, io.stream);
        mapsResponseCache.set(cacheKey, {
          text: nativeFinal,
          places,
          memoriesAppliedCount,
          model: GROUNDING_MODEL,
        });
        return {
          text: nativeFinal,
          places,
          latencyMs: Math.max(1, Date.now() - startedAt),
          memoriesAppliedCount,
          model: GROUNDING_MODEL,
          cached: false,
        };
      }
    } catch {
      // Free-tier keys often have 0 quota on built-in googleMaps grounding -> fall through to live OSM/Photon + Gemini synthesis
    }
  }

  // 2) Live Real Geographic Lookup (Photon + Nominatim around exact GPS) + Gemini summary
  io.emit({ type: 'status', text: 'جارٍ رصد أقرب الأماكن والمسافات الحية...' });
  const livePlaces = await fetchLiveNearbyPlaces(query, latitude, longitude);
  const placesContext = livePlaces
    .map((p, i) => `${i + 1}. ${p.title} — ${p.snippets[0] ?? ''}`)
    .join('\n');

  const summaryConfig = {
    systemInstruction: `أنت دليل الأماكن والخرائط في إيقاع اليوم. اعتمد على الأماكن الحقيقية المرفقة أدناه بدون اختلاق أسماء، واكتب بوضوح واختصار.${memLines}`,
  };
  const summaryContents = `طلب المستخدم: ${query}\nإحداثياته الحالية: (${latitude.toFixed(4)}, ${longitude.toFixed(4)})\n\nالأماكن القريبة الفعلية المرصودة الآن:\n${placesContext}\n\nقدّم إجابة عربية سريعة، منظمة، وعملية توضح أقرب الخيارات والمسافات ونصيحة سريعة (بنظام 12 ساعة ص/م عند ذكر أي وقت).`;

  let summaryText = '';
  if (io.stream) {
    const summaryStream = await ai.models.generateContentStream({
      model: GROUNDING_MODEL,
      contents: summaryContents,
      config: summaryConfig,
    });
    let streamedText = '';
    for await (const chunk of summaryStream) {
      if (io.isAborted()) break;
      const delta = chunk.text ?? '';
      if (delta) {
        streamedText += delta;
        io.emit({ type: 'delta', text: delta });
      }
    }
    summaryText = streamedText.trim();
  } else {
    const summaryRes = await ai.models.generateContent({
      model: GROUNDING_MODEL,
      contents: summaryContents,
      config: summaryConfig,
    });
    summaryText = (summaryRes.text ?? '').trim();
  }

  const finalText =
    summaryText || `إليك أقرب النتائج المرصودة حول موقعك الحالي (${livePlaces.length - 1} موقع):`;
  const cleanPlaces = livePlaces.map(({ title, uri, snippets }) => ({ title, uri, snippets }));

  mapsResponseCache.set(cacheKey, {
    text: finalText,
    places: cleanPlaces,
    memoriesAppliedCount,
    model: GROUNDING_MODEL,
  });

  return {
    text: finalText,
    places: cleanPlaces,
    latencyMs: Math.max(1, Date.now() - startedAt),
    memoriesAppliedCount,
    model: GROUNDING_MODEL,
    cached: false,
  };
}

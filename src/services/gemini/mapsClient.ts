import { apiStreamGeminiChatClient } from './chatStream';
import type { ChatRequestPayload, ChatStreamHandlers, GeminiRoute } from './config';
import { lookupNearbyPlaces, toAbortError, type RankedGroundingPlace } from './placesLookup';

export async function apiStreamGeminiMapsClient(
  payload: {
    query: string;
    lat?: number;
    lng?: number;
    memories?: Array<{ ruleText: string; category?: string }>;
    constitutionBrief?: string;
  },
  handlers: ChatStreamHandlers
): Promise<boolean> {
  if (handlers.signal?.aborted) throw toAbortError(handlers.signal);

  const startedAt = Date.now();
  const query = (payload.query || '').trim();
  const lat = typeof payload.lat === 'number' ? payload.lat : 31.1953;
  const lng = typeof payload.lng === 'number' ? payload.lng : 31.5212;

  handlers.onStatus?.('جارٍ البحث الجغرافي المباشر حول موقعك...');

  let places: RankedGroundingPlace[] = [];
  try {
    places = await lookupNearbyPlaces({ query, lat, lng, signal: handlers.signal });
  } catch (err) {
    if (handlers.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw toAbortError(handlers.signal);
    }
    // ignore overpass/photon/nominatim failures and let Gemini synthesize
  }

  if (handlers.signal?.aborted) throw toAbortError(handlers.signal);

  handlers.onStatus?.('جارٍ تلخيص الأماكن عبر Gemini...');

  const placesContext =
    places.length > 0
      ? places
          .map((p, i) => `${i + 1}. ${p.title} (${(p.snippets ?? []).join(' - ')}) - رابط خرائط: ${p.uri}`)
          .join('\n')
      : 'لم تتوفر نتائج تلقائية مباشرة من الخريطة.';

  const prompt = `أنت دليل الأماكن والخرائط في تطبيق «إيقاع اليوم».
المستخدم يبحث عن: "${query}"
موقعه الحالي: خط عرض ${lat} وخط طول ${lng}.
النتائج الجغرافية المكتشفة (مرتبة بـ rankPreference: 'DISTANCE' ووضع المشي walking mode من نطاق 300–500 متر):
${placesContext}

أجب باختصار مباشر وودود باللغة العربية. اختر أقرب مسجد/مكان قابل للمشي (300–500 متر أولاً) ولا تفضّل المساجد الأكبر أو الأشهر إذا كانت أبعد مسافةً — رتّب من الأقرب فالأقرب بالمتر ومدة المشي بالدقائق. Strictly prioritize walking distance (rankPreference: 'DISTANCE', walking mode, 300m–500m first) and pick the closest walkable mosque rather than larger/farther ones.`;

  const chatPayload: ChatRequestPayload & { route?: GeminiRoute } = {
    message: prompt,
    route: 'fast',
    contextSummary: payload.constitutionBrief,
    memories: payload.memories?.map((m, idx) => ({
      id: `m-${idx}`,
      category: m.category || 'general',
      ruleText: m.ruleText,
    })),
  };

  return apiStreamGeminiChatClient(chatPayload, {
    signal: handlers.signal,
    onStatus: handlers.onStatus,
    onDelta: handlers.onDelta,
    onDone: (donePayload) => {
      handlers.onDone({
        ...donePayload,
        places: places.length > 0 ? places : donePayload.places,
        latencyMs: Math.max(1, Date.now() - startedAt),
      });
    },
  });
}

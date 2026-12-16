import { getGeminiClient, getTodayIso, safeTimeZone } from '../config';
import { GeminiTtlLruCache } from './geminiShared';
import {
  GROUNDING_MODEL,
  GroundingIO,
  GroundingInput,
  SearchResult,
  SearchSource,
  WebChunk,
  buildGeoCacheKey,
  buildMemLines,
} from './geminiGroundingShared';
import { fetchLiveWebSearchFallback } from './geminiWebFallback';

interface CachedSearchValue {
  text: string;
  sources: SearchSource[];
  memoriesAppliedCount: number;
  model: string;
}

const searchResponseCache = new GeminiTtlLruCache<CachedSearchValue>(80, 10 * 60_000);

function buildSearchCacheKey(
  query: string,
  lat: number,
  lng: number,
  memories?: Array<{ ruleText: string; category?: string }>,
  constitutionBrief?: string,
  timeZone = 'UTC'
): string {
  return buildGeoCacheKey(
    ['search_v1', getTodayIso(timeZone), timeZone],
    query,
    lat,
    lng,
    2,
    memories,
    constitutionBrief
  );
}

function collectWebSources(chunks: WebChunk[], dedupe: boolean): SearchSource[] {
  const seen = new Set<string>();
  const sources: SearchSource[] = [];
  for (const c of chunks) {
    const uri = c.web?.uri;
    if (!uri) continue;
    if (dedupe) {
      if (seen.has(uri)) continue;
      seen.add(uri);
    }
    sources.push({ title: c.web?.title ?? uri ?? 'مصدر ويب', uri });
  }
  return sources;
}

export async function runSearchQuery(
  query: string,
  input: GroundingInput,
  startedAt: number,
  io: GroundingIO
): Promise<SearchResult> {
  const { lat, lng, memories, constitutionBrief, bypassCache } = input;
  const latitude = typeof lat === 'number' ? lat : 31.1953;
  const longitude = typeof lng === 'number' ? lng : 31.5212;
  const memoriesAppliedCount = Array.isArray(memories) ? memories.length : 0;
  const timeZone = safeTimeZone(input.timeZone);
  const cacheKey = buildSearchCacheKey(query, latitude, longitude, memories, constitutionBrief, timeZone);

  if (!bypassCache) {
    const cached = searchResponseCache.get(cacheKey);
    if (cached) {
      io.emit({ type: 'delta', text: cached.text });
      return {
        text: cached.text,
        sources: cached.sources,
        latencyMs: Math.max(1, Date.now() - startedAt),
        memoriesAppliedCount: cached.memoriesAppliedCount,
        model: cached.model,
        cached: true,
      };
    }
  }

  io.emit({ type: 'status', text: 'جارٍ البحث المباشر وتجميع المصادر الحية...' });

  const memLines = buildMemLines(memories);
  const ai = getGeminiClient();

  // 1) Native Gemini Google Search grounding
  try {
    const nativeConfig = {
      systemInstruction: `أجب بالعربية بدقة واختصار مستنداً إلى نتائج البحث الحية، مع احترام نظام 12 ساعة (ص/م) والدستور الشخصي وذاكرة المستخدم.${constitutionBrief ? `\n${constitutionBrief.slice(0, 500)}` : ''}${memLines}`,
      tools: [{ googleSearch: {} }],
    };

    let nativeText = '';
    let nativeChunks: WebChunk[] = [];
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
      const sources = collectWebSources(nativeChunks, io.stream);
      searchResponseCache.set(cacheKey, {
        text: nativeFinal,
        sources,
        memoriesAppliedCount,
        model: GROUNDING_MODEL,
      });
      return {
        text: nativeFinal,
        sources,
        latencyMs: Math.max(1, Date.now() - startedAt),
        memoriesAppliedCount,
        model: GROUNDING_MODEL,
        cached: false,
      };
    }
  } catch {
    // Free-tier keys often have 0 quota on built-in googleSearch grounding -> fall through to live web sources + Gemini synthesis
  }

  // 2) Live Multi-Source Web Search Fallback + Gemini synthesis
  io.emit({ type: 'status', text: 'جارٍ تحليل المصادر وصياغة الإجابة الفورية...' });
  const liveWeb = await fetchLiveWebSearchFallback(query, latitude, longitude, timeZone);

  const synthConfig = {
    systemInstruction: `أنت باحث ذكي وسريع في إيقاع اليوم. أجب بالعربية بدقة ووضوح واختصار مستنداً إلى البيانات الحية المرفقة، وحوّل أي وقت إلى نظام 12 ساعة (ص/م) مع احترام الدستور الشخصي وذاكرة المستخدم.${constitutionBrief ? `\n${constitutionBrief.slice(0, 500)}` : ''}${memLines}`,
  };
  const synthContents = `سؤال البحث: ${query}\n\nنتائج ومصادر حية تم جلبها الآن:\n${liveWeb.contextText || 'لا توجد مقتطفات إضافية — أجب بدقة علمية ووضّح إن كان الأمر يحتاج متابعة حية.'}`;

  let synthText = '';
  if (io.stream) {
    const synthStream = await ai.models.generateContentStream({
      model: GROUNDING_MODEL,
      contents: synthContents,
      config: synthConfig,
    });
    let streamedText = '';
    for await (const chunk of synthStream) {
      if (io.isAborted()) break;
      const delta = chunk.text ?? '';
      if (delta) {
        streamedText += delta;
        io.emit({ type: 'delta', text: delta });
      }
    }
    synthText = streamedText.trim();
  } else {
    const synthRes = await ai.models.generateContent({
      model: GROUNDING_MODEL,
      contents: synthContents,
      config: synthConfig,
    });
    synthText = (synthRes.text ?? '').trim();
  }

  const finalText = synthText || 'تم جلب نتائج البحث.';
  searchResponseCache.set(cacheKey, {
    text: finalText,
    sources: liveWeb.sources,
    memoriesAppliedCount,
    model: GROUNDING_MODEL,
  });

  return {
    text: finalText,
    sources: liveWeb.sources,
    latencyMs: Math.max(1, Date.now() - startedAt),
    memoriesAppliedCount,
    model: GROUNDING_MODEL,
    cached: false,
  };
}

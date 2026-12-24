import { isAuthError } from './attemptPolicy';
import { cleanDisplayMessageText } from '../geminiSanitizer/callParser';
import { fetchGeminiChatNonStream, readChatStream } from './chatShared';
import {
  GEMINI_CHAT_TOTAL_BUDGET_MS, GEMINI_SEARCH_FIRST_TOKEN_TIMEOUT_MS, getGeminiApiKey, resolveGeminiModelOrder,
  type ChatStreamHandlers,
} from './config';
import { formatFriendlyGeminiErrorAr } from './errorsAndStatus';
import { GeminiBusyError, GeminiTimeoutError } from './quotaState';

export { fetchGeminiChatNonStream } from './chatShared';

function collectSearchGrounding() {
  const sources = new Map<string, { title: string; uri: string }>();
  let hasSearchQueries = false;

  return {
    add(metadata: unknown) {
      const grounding = metadata as { groundingChunks?: unknown; webSearchQueries?: unknown } | null;
      const queries = grounding?.webSearchQueries;
      hasSearchQueries ||= Array.isArray(queries) &&
        queries.some((query) => typeof query === 'string' && query.trim().length > 0);

      if (!Array.isArray(grounding?.groundingChunks)) return;
      for (const chunk of grounding.groundingChunks) {
        const web = chunk?.web as { uri?: unknown; title?: unknown } | undefined;
        const uri = typeof web?.uri === 'string' ? web.uri.trim() : '';
        if (!/^https?:\/\//i.test(uri)) continue;
        try {
          const url = new URL(uri);
          if (sources.has(url.href)) continue;
          const title = typeof web?.title === 'string' ? web.title.trim() : '';
          sources.set(url.href, { title: title || url.hostname, uri });
        } catch {
          // A malformed citation should not hide the rest of the results.
        }
      }
    },
    result() {
      return { sources: [...sources.values()], hasSearchQueries };
    },
  };
}

export async function apiStreamGeminiSearchClient(
  payload: {
    query: string;
    lat?: number;
    lng?: number;
    memories?: Array<{ ruleText: string; category?: string }>;
    constitutionBrief?: string;
  },
  handlers: ChatStreamHandlers,
): Promise<boolean> {
  const startedAt = Date.now();
  const query = typeof payload.query === 'string' ? payload.query.trim() : '';
  if (!query) throw new Error('استعلام البحث مطلوب.');
  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new Error('مفتاح Google Gemini API غير متوفر — تفضل بإضافته في إعدادات التطبيق.');
  handlers.onStatus?.('جارٍ البحث على الويب...');

  const memories = (payload.memories ?? [])
    .flatMap((memory) => typeof memory?.ruleText === 'string' && memory.ruleText.trim() ? [memory.ruleText.trim()] : [])
    .slice(0, 12);
  const instructions = [
    'ابحث في الويب باستخدام Google Search قبل الإجابة، واستند إلى المصادر التي يعيدها البحث.',
    'أجب باللغة العربية بوضوح واختصار، واستخدم نظام التوقيت 12 ساعة (ص/م).',
    'لا تخمّن الأسعار أو المعلومات الطبية، ولا تكتب روابط من عندك.',
    'استخدم تفضيلات المستخدم لصياغة الرد فقط، ولا تدرجها في استعلامات البحث.',
    payload.constitutionBrief?.slice(0, 600),
    ...memories.map((memory) => memory.slice(0, 180)),
  ].filter(Boolean).join('\n');
  const body = {
    contents: [{ role: 'user', parts: [{ text: query }] }],
    systemInstruction: { parts: [{ text: instructions }] },
    generationConfig: { maxOutputTokens: 2048 },
    tools: [{ googleSearch: {} }],
  };
  const route = 'fast';
  const models = resolveGeminiModelOrder(route);
  const deadline = startedAt + GEMINI_CHAT_TOTAL_BUDGET_MS;
  const budget = { remaining: 2 };
  let lastError: unknown;

  search: for (const receive of [readChatStream, fetchGeminiChatNonStream]) {
    for (const model of models) {
      if (handlers.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (!budget.remaining || Date.now() >= deadline) break;
      // Metadata can arrive after the final text event. Keep it scoped to this attempt.
      const grounding = collectSearchGrounding();
      let answer: string;
      try {
        const parts = await receive({
          body, apiKey, model, route, deadline, budget, signal: handlers.signal, onGroundingMetadata: grounding.add,
          firstBytesMs: GEMINI_SEARCH_FIRST_TOKEN_TIMEOUT_MS, onActivity: handlers.onActivity,
        });
        answer = cleanDisplayMessageText(parts.filter((part) => !part.thought).map((part) => part.text ?? '').join(''));
        if (!answer) throw new Error('Empty Gemini response');
      } catch (error) {
        lastError = error;
        if (isAuthError(error)) break search;
        continue;
      }
      if (handlers.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

      const { sources, hasSearchQueries } = grounding.result();
      const text = sources.length > 0 ? answer : hasSearchQueries
        ? 'لم يُرجع البحث مصادر قابلة للتحقق. جرّب إعادة صياغة السؤال.'
        : 'تعذّر الحصول على نتائج بحث موثّقة. جرّب البحث مرة أخرى.';
      handlers.onDelta(text);
      handlers.onDone({
        text, sources, model, cached: false, memoriesAppliedCount: memories.length,
        latencyMs: Math.max(1, Date.now() - startedAt),
      });
      return true;
    }
  }
  if (handlers.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (!lastError || lastError instanceof GeminiTimeoutError) throw new GeminiTimeoutError();
  if (lastError instanceof GeminiBusyError) throw lastError;
  throw new Error(formatFriendlyGeminiErrorAr(lastError));
}

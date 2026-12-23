import { GeminiBusyError, quotaForKey, roundError, waitForQuota } from './quotaState';
import { routeForChat } from './modelRouter';
import { runToolLoop, type GeminiContent, type GeminiModelPart } from '../../ai/toolLoop';
import {
  GEMINI_CHAT_FIRST_TOKEN_TIMEOUT_MS, GEMINI_CHAT_TOTAL_BUDGET_MS, getGeminiApiKey,
  markModelUnavailable, rememberWorkingModel, resolveGeminiModelOrder, thinkingConfigFor,
  type ChatRequestPayload, type ChatStreamHandlers, type GeminiRoute,
} from './config';
import { finalizeChatStreamResult } from './chatStreamFinalize';
import { buildChatSystemInstruction, normalizeGeminiHistory } from './chatPromptBuilder';
import { getGeminiChatTools } from './tools';
import { formatFriendlyGeminiErrorAr } from './errorsAndStatus';
import {
  fetchGeminiChatNonStream, hasAnswer, postChatRound, withChatRoundTimeout, type ChatRoundRequest, type GeminiResponse,
} from './chatShared';

export async function readChatStream(request: ChatRoundRequest): Promise<GeminiModelPart[]> {
  return withChatRoundTimeout(request, GEMINI_CHAT_FIRST_TOKEN_TIMEOUT_MS, async (signal, clearFirstBytesTimeout) => {
    let res = await postChatRound(request, signal, true, true);
    if (res.status === 400 && thinkingConfigFor(request.model, request.route)) {
      const error: GeminiResponse = await res.clone().json().catch(() => ({}));
      if (/thinking/i.test(error.error?.message ?? '')) res = await postChatRound(request, signal, true, false);
    }
    if (!res.ok) {
      if (res.status === 404) markModelUnavailable(request.model);
      const data: GeminiResponse = await res.json().catch(() => ({}));
      throw roundError(res.status, data.error);
    }
    if (!res.body) throw new Error('Empty response body stream');

    const parts: GeminiModelPart[] = [];
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    const processLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return;
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') return;
      let parsed: GeminiResponse;
      try {
        parsed = JSON.parse(data);
      } catch {
        return;
      }
      if (parsed.error) throw roundError(200, parsed.error);
      const candidate = parsed.candidates?.[0];
      request.onGroundingMetadata?.(candidate?.groundingMetadata);
      parts.push(...(candidate?.content?.parts ?? []));
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value.length) clearFirstBytesTimeout();
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.forEach(processLine);
      }
      processLine(buffer + decoder.decode());
    } finally {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    if (!hasAnswer(parts)) throw new Error('Empty Gemini response');
    return parts;
  });
}

export async function apiStreamGeminiChatClient(
  payload: ChatRequestPayload,
  handlers: ChatStreamHandlers,
): Promise<boolean> {
  const startedAt = Date.now();
  const userMessage = typeof payload.message === 'string' ? payload.message.trim() : '';
  if (!userMessage) throw new Error('الرسالة مطلوبة.');
  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new Error('مفتاح Google Gemini API غير متوفر — تفضل بإضافته في إعدادات التطبيق.');
  handlers.onStatus?.('جارٍ الرد المباشر من Google Gemini...');

  const route: GeminiRoute = routeForChat(userMessage);
  const quota = quotaForKey(apiKey);
  const budget = { remaining: 2 };
  const { systemInstruction, memoriesAppliedCount } = buildChatSystemInstruction(payload, { lean: route === 'fast' });
  const contents: GeminiContent[] = [
    ...normalizeGeminiHistory(payload.history),
    { role: 'user', parts: [{ text: userMessage }] },
  ];
  const modelOrder = resolveGeminiModelOrder(route);
  const deadline = startedAt + GEMINI_CHAT_TOTAL_BUDGET_MS;

  try {
    const result = await runToolLoop({
      contents, context: { payload, now: new Date(startedAt) }, signal: handlers.signal,
      generate: async (conversation, includeRead, activeModel) => {
        const models = activeModel ? [activeModel] : modelOrder;
        let ready = quota.ready(models);
        const busy = quota.earliest(models);
        if (!ready.length && busy && budget.remaining === 2 && busy.retryAt < deadline - 3000) {
          handlers.onStatus?.(busy.message);
          await waitForQuota(busy.retryAt - Date.now(), handlers.signal);
          if (getGeminiApiKey() !== apiKey) throw new Error('تغيّر المفتاح. أعد إرسال الرسالة.');
          ready = quota.ready(models);
        }
        if (!ready.length && busy) throw quota.earliest(models);
        let lastError: unknown;
        let retryAsJson: string | undefined;
        let limited: GeminiBusyError | undefined;
        while (budget.remaining && Date.now() < deadline) {
          handlers.signal?.throwIfAborted();
          const model = retryAsJson ?? ready.shift();
          if (!model) break;
          const body = {
            contents: conversation,
            systemInstruction: { parts: [{ text: systemInstruction }] },
            generationConfig: { temperature: 0.7, maxOutputTokens: 2048 },
            tools: getGeminiChatTools(includeRead && budget.remaining > 1),
          };
          try {
            const receive = retryAsJson ? fetchGeminiChatNonStream : readChatStream;
            const parts = await receive({ body, apiKey, model, route, deadline, budget, signal: handlers.signal });
            rememberWorkingModel(route, model);
            return { parts, model };
          } catch (error) {
            if (error instanceof GeminiBusyError) {
              quota.pause(model, error);
              limited = error;
            } else if (error instanceof Error && 'status' in error && [400, 401, 403].includes(Number(error.status))) {
              throw error;
            } else if (!limited && !(error instanceof Error && 'status' in error)) {
              retryAsJson = model;
            }
            lastError = error;
          }
        }
        if (limited) throw quota.earliest(models) ?? limited;
        throw lastError ?? new Error('تعذّر إكمال الطلب. جرّب مرة أخرى.');
      },
    });
    if (handlers.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    result.deltas.forEach((delta) => handlers.onDelta(delta));
    finalizeChatStreamResult({
      fullText: result.deltas.join(''), collectedFnCalls: result.proposals, payload, startedAt,
      memoriesAppliedCount, activeModelUsed: result.model, handlers, usedReadTools: result.usedReadTools,
    });
    return true;
  } catch (error) {
    if (handlers.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (error instanceof GeminiBusyError) throw error;
    throw new Error(formatFriendlyGeminiErrorAr(error));
  }
}

import { GeminiBusyError, GeminiTimeoutError, quotaForKey, waitForQuota } from './quotaState';
import { routeForChat } from './modelRouter';
import { runToolLoop, type GeminiContent } from '../../ai/toolLoop';
import {
  firstTokenMsFor, GEMINI_CHAT_TOTAL_BUDGET_MS, GEMINI_SEARCH_FIRST_TOKEN_TIMEOUT_MS, getGeminiApiKey,
  rememberWorkingModel, resolveGeminiModelOrder,
  type ChatPrompt, type ChatRequestPayload, type ChatStreamHandlers, type GeminiRoute,
} from './config';
import { finalizeChatStreamResult } from './chatStreamFinalize';
import { buildChatSystemInstruction, normalizeGeminiHistory } from './chatPromptBuilder';
import { getGeminiChatTools } from './tools';
import { formatFriendlyGeminiErrorAr } from './errorsAndStatus';
import {
  fetchGeminiChatNonStream, mergeUsageMetadata, readChatStream, type GeminiUsageMetadata,
} from './chatShared';
import { decideAfterError, STATUS_READING_AR, STATUS_RETRY_AR, STATUS_SLOW_MODEL_AR } from './attemptPolicy';
import { recordChatTrace, type ChatTrace } from './chatTrace';

/** Five normal hops plus one restart. */
const MAX_TURN_REQUESTS = 10;

export { readChatStream } from './chatShared';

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

  const requested = payload.route ?? routeForChat(userMessage);
  const route: GeminiRoute = requested === 'search' ? 'fast' : requested;
  const firstBytesMs = requested === 'search' ? GEMINI_SEARCH_FIRST_TOKEN_TIMEOUT_MS : firstTokenMsFor(route);
  const quota = quotaForKey(apiKey);
  const prompt: ChatPrompt = buildChatSystemInstruction(payload, { lean: route === 'fast' });
  const { systemInstruction, memoriesAppliedCount, turnContext } = prompt;
  const contents: GeminiContent[] = [
    ...normalizeGeminiHistory(payload.history),
    { role: 'user', parts: [...(turnContext ? [{ text: turnContext }] : []), { text: userMessage }] },
  ];
  const modelOrder = resolveGeminiModelOrder(route);
  const deadline = startedAt + GEMINI_CHAT_TOTAL_BUDGET_MS;
  let totalUsage: GeminiUsageMetadata | undefined;
  const turn = {
    budget: { remaining: MAX_TURN_REQUESTS }, failed: new Set<string>(), hops: 0,
    textShown: false, muted: false, jsonUsed: false, badRequestUsed: false, restartable: false, restarted: false,
    firstWordMs: undefined as number | undefined,
  };
  const show = (delta: string) => {
    turn.textShown = true;
    turn.firstWordMs ??= Date.now() - startedAt;
    handlers.onDelta(delta);
  };
  // Status lines are only useful before the first word.
  const status = (text: string) => { if (!turn.textShown) handlers.onStatus?.(text); };
  const trace = (outcome: ChatTrace['outcome'], model?: string) => recordChatTrace({
    route: requested, outcome, model, hops: turn.hops, attempts: MAX_TURN_REQUESTS - turn.budget.remaining,
    firstWordMs: turn.firstWordMs, totalMs: Date.now() - startedAt, promptTokens: totalUsage?.promptTokenCount,
    cachedTokens: totalUsage?.cachedContentTokenCount, thinkingTokens: totalUsage?.thoughtsTokenCount,
  });

  const generate = async (conversation: GeminiContent[], includeRead: boolean, activeModel?: string) => {
    turn.restartable = false;
    const models = activeModel ? [activeModel] : modelOrder.filter((m) => !turn.failed.has(m));
    const hopBudget = { remaining: Math.max(3, models.length) };
    let ready = quota.ready(models);
    const busy = quota.earliest(models);
    if (!ready.length && busy && !activeModel && busy.retryAt < deadline - firstBytesMs) {
      status(busy.message);
      await waitForQuota(busy.retryAt - Date.now(), handlers.signal);
      if (getGeminiApiKey() !== apiKey) throw new Error('تغيّر المفتاح. أعد إرسال الرسالة.');
      ready = quota.ready(models);
    }
    if (!ready.length && busy) {
      turn.restartable = Boolean(activeModel) && !turn.textShown;
      throw quota.earliest(models);
    }
    if (activeModel) status(STATUS_READING_AR);
    let lastError: unknown;
    let jsonModel: string | undefined;
    let limited: GeminiBusyError | undefined;
    while (hopBudget.remaining && turn.budget.remaining && Date.now() < deadline) {
      handlers.signal?.throwIfAborted();
      const wasJson = jsonModel !== undefined;
      const model = jsonModel ?? ready.shift();
      jsonModel = undefined;
      if (!model) break;
      const body = {
        contents: conversation,
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: { maxOutputTokens: 2048 },
        tools: getGeminiChatTools(includeRead),
      };
      let roundUsage: GeminiUsageMetadata | undefined;
      try {
        const receive = wasJson ? fetchGeminiChatNonStream : readChatStream;
        const parts = await receive({
          body, apiKey, model, route, deadline, firstBytesMs, budget: hopBudget, turnBudget: turn.budget,
          signal: handlers.signal, onActivity: handlers.onActivity,
          onUsageMetadata: (u) => { if (u) roundUsage = u; },
          onTextDelta: wasJson || turn.muted ? undefined : show,
        });
        totalUsage = mergeUsageMetadata(totalUsage, roundUsage);
        rememberWorkingModel(route, model);
        turn.hops++;
        return { parts, model };
      } catch (error) {
        if (error instanceof GeminiBusyError) {
          quota.pause(model, error);
          limited = error;
        }
        lastError = error;
        const action = decideAfterError(error, {
          aborted: Boolean(handlers.signal?.aborted), textShown: turn.textShown, wasJson,
          jsonUsed: turn.jsonUsed, badRequestUsed: turn.badRequestUsed,
        });
        if (action === 'json') {
          turn.jsonUsed = true;
          jsonModel = model;
          // The final reply replaces the partial: nothing may be appended to it meanwhile.
          turn.muted = turn.textShown;
          status(STATUS_RETRY_AR);
          continue;
        }
        turn.failed.add(model);
        if (action === 'stop') throw error;
        if (action === 'bad-request') turn.badRequestUsed = true;
        turn.restartable = Boolean(activeModel) && !turn.textShown;
        if (ready.length) status(error instanceof GeminiTimeoutError ? STATUS_SLOW_MODEL_AR : STATUS_RETRY_AR);
      }
    }
    if (limited && !(lastError instanceof GeminiTimeoutError)) throw quota.earliest(models) ?? limited;
    throw lastError ?? new GeminiTimeoutError();
  };

  const runTurn = async () => {
    for (;;) {
      try {
        return await runToolLoop({
          contents, context: { payload, now: new Date(startedAt) }, signal: handlers.signal, generate,
        });
      } catch (error) {
        // A later hop is pinned to its model's signatures, so the only failover is a fresh start.
        const untried = modelOrder.filter((m) => !turn.failed.has(m));
        if (!turn.restartable || turn.restarted || handlers.signal?.aborted || !turn.budget.remaining ||
          !quota.ready(untried).length || deadline - Date.now() < firstBytesMs) throw error;
        turn.restarted = true;
        status(error instanceof GeminiTimeoutError ? STATUS_SLOW_MODEL_AR : STATUS_RETRY_AR);
      }
    }
  };

  try {
    const result = await runTurn();
    if (handlers.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (!turn.textShown) result.deltas.forEach(show);
    trace('ok', result.model);
    finalizeChatStreamResult({
      fullText: result.deltas.join(''), collectedFnCalls: result.proposals, payload, startedAt,
      memoriesAppliedCount, activeModelUsed: result.model, handlers, usedReadTools: result.usedReadTools,
      usageMetadata: totalUsage,
    });
    return true;
  } catch (error) {
    if (handlers.signal?.aborted) {
      trace('aborted');
      throw new DOMException('Aborted', 'AbortError');
    }
    trace(error instanceof GeminiTimeoutError ? 'timeout' : error instanceof GeminiBusyError ? 'busy' : 'error');
    if (error instanceof GeminiBusyError || error instanceof GeminiTimeoutError) throw error;
    throw new Error(formatFriendlyGeminiErrorAr(error));
  }
}

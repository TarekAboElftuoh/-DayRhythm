import { FunctionCall, ThinkingLevel } from '@google/genai';
import { sanitizeGeminiOutputText, extractPendingProposalFromFunctionCalls } from '../../src/services/geminiSanitizer';
import { getGeminiClient } from '../config';
import {
  ChatRequestPayload,
  isRetryableGeminiError,
  markGeminiProbeOnline,
} from './geminiShared';
import {
  GEMINI_CHAT_MODEL_CHAIN,
  GEMINI_CHAT_TOOLS,
  buildChatCacheKey,
  buildChatSystemInstruction,
  chatResponseCache,
  normalizeGeminiHistory,
  shouldAttachChatTools,
} from './geminiChatHelpers';

// Shared ultra-low-latency streaming core used by BOTH persistent WebSocket (/ws/sync) & HTTP SSE (/api/chat/stream)
export async function executeGeminiChatStream(
  payload: ChatRequestPayload,
  emit: (event: Record<string, unknown>) => void,
  isAborted: () => boolean,
  uid: string
): Promise<void> {
  const startedAt = Date.now();
  const userMessage = typeof payload.message === 'string' ? payload.message.trim() : '';
  if (!userMessage) {
    emit({ type: 'error', error: 'الرسالة مطلوبة.' });
    return;
  }
  const formattedHistory = normalizeGeminiHistory(payload.history);
  const cacheKey = buildChatCacheKey({ ...payload, message: userMessage }, formattedHistory, uid);

  if (!payload.bypassCache) {
    const cached = chatResponseCache.get(cacheKey);
    if (cached) {
      emit({ type: 'delta', text: cached.text });
      emit({
        type: 'done',
        text: cached.text,
        latencyMs: Math.max(1, Date.now() - startedAt),
        memoriesAppliedCount: cached.memoriesAppliedCount,
        model: cached.model,
        cached: true,
      });
      return;
    }
  }

  emit({ type: 'status', text: 'جارٍ الرد السريع وفق ذاكرتك...' });

  const ai = getGeminiClient();
  const needsTools = shouldAttachChatTools(userMessage);
  const { systemInstruction, memoriesAppliedCount } = buildChatSystemInstruction(payload, {
    lean: !needsTools,
  });

  let activeModel: string = GEMINI_CHAT_MODEL_CHAIN[0];
  let fullText = '';
  const collectedFnCalls: FunctionCall[] = [];
  let streamCompleted = false;
  let lastStreamErr: unknown = null;

  for (const candidateModel of GEMINI_CHAT_MODEL_CHAIN) {
    if (isAborted()) return;
    activeModel = candidateModel;
    let firstChunkTimer: ReturnType<typeof setTimeout> | null = null;
    try {
      const chat = ai.chats.create({
        model: candidateModel,
        history: formattedHistory,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel:
              candidateModel === 'gemini-3.1-flash-lite'
                ? ThinkingLevel.MINIMAL
                : ThinkingLevel.LOW,
          },
          ...(needsTools ? { tools: GEMINI_CHAT_TOOLS } : {}),
        },
      });

      // Ultra-fast 5s failover if the primary model stalls before producing its first chunk
      const streamPromise = chat.sendMessageStream({ message: userMessage });
      const timeoutPromise = new Promise<never>((_, reject) => {
        firstChunkTimer = setTimeout(
          () => reject(new Error('503 UNAVAILABLE: stream_connect_timeout')),
          5_000
        );
      });
      const stream = await Promise.race([streamPromise, timeoutPromise]);
      if (firstChunkTimer) {
        clearTimeout(firstChunkTimer);
        firstChunkTimer = null;
      }

      for await (const chunk of stream) {
        if (isAborted()) break;
        const delta = chunk.text ?? '';
        if (delta) {
          fullText += delta;
          emit({ type: 'delta', text: delta });
        }
        if (Array.isArray(chunk.functionCalls) && chunk.functionCalls.length > 0) {
          collectedFnCalls.push(...chunk.functionCalls);
        }
      }
      streamCompleted = true;
      break;
    } catch (modelErr: unknown) {
      if (firstChunkTimer) clearTimeout(firstChunkTimer);
      lastStreamErr = modelErr;
      if (!fullText && isRetryableGeminiError(modelErr)) {
        continue;
      }
      throw modelErr;
    }
  }

  if (isAborted()) return;

  if (!streamCompleted) {
    throw lastStreamErr ?? new Error('تعذر الاتصال بـ Gemini حالياً.');
  }

  const sanitized = sanitizeGeminiOutputText(fullText, collectedFnCalls);
  const pendingProposal = extractPendingProposalFromFunctionCalls(sanitized.recoveredFnCalls);
  const finalText =
    sanitized.cleanText ||
    pendingProposal?.summaryAr ||
    'أعددتُ التعديلات المطلوبة — راجع التفاصيل وأكد التنفيذ.';

  // Cache purely informational responses (never cache mutating tool proposals)
  if (!pendingProposal && finalText.length > 0) {
    chatResponseCache.set(cacheKey, {
      text: finalText,
      memoriesAppliedCount,
      model: activeModel,
    });
  }

  const streamLatencyMs = Math.max(1, Date.now() - startedAt);
  markGeminiProbeOnline(activeModel, streamLatencyMs);

  emit({
    type: 'done',
    text: finalText,
    pendingProposal,
    latencyMs: streamLatencyMs,
    memoriesAppliedCount,
    model: activeModel,
    cached: false,
  });
}

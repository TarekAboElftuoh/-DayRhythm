import { TIME_ZONE_HEADER } from '../config/time';
import type { Express } from 'express';
import { ThinkingLevel, type GoogleGenAI } from '@google/genai';
import { sanitizeGeminiOutputText, extractPendingProposalFromFunctionCalls } from '../../src/services/geminiSanitizer';
import { requireFirebaseAuth } from '../security';
import { getGeminiClient } from '../config';
import {
  ChatRequestPayload,
  formatFriendlyGeminiErrorAr,
  geminiHttpLimiter,
  isRetryableGeminiError,
  markGeminiProbeOnline,
  startSse,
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
import { executeGeminiChatStream } from './geminiChatStream';

export { executeGeminiChatStream };

export function registerGeminiChatRoutes(app: Express): void {
  // 3A. Fast Streaming Multi-turn Gemini Chat (SSE with TCP_NODELAY + TTL/LRU Caching + automatic failover)
  app.post('/api/chat/stream', requireFirebaseAuth, geminiHttpLimiter.middleware, async (req, res) => {
    const payload = (req.body ?? {}) as ChatRequestPayload;
      payload.timeZone = req.get(TIME_ZONE_HEADER) || payload.timeZone;
    if (!payload?.message || typeof payload.message !== 'string') {
      res.status(400).json({ error: 'الرسالة مطلوبة.' });
      return;
    }

    req.socket?.setNoDelay?.(true);
    const writeEvent = startSse(res);

    try {
      await executeGeminiChatStream(payload, writeEvent, () => res.writableEnded, res.locals.firebaseUser.uid);
      res.end();
    } catch (err: unknown) {
      writeEvent({ type: 'error', error: formatFriendlyGeminiErrorAr(err) });
      res.end();
    }
  });

  // 3B. Multi-turn Gemini Chat JSON Fallback (with TTL/LRU Caching + resilient model failover + Memories)
  app.post('/api/chat', requireFirebaseAuth, geminiHttpLimiter.middleware, async (req, res) => {
    const startedAt = Date.now();
    try {
      const payload = (req.body ?? {}) as ChatRequestPayload;
      payload.timeZone = req.get(TIME_ZONE_HEADER) || payload.timeZone;
      if (!payload?.message || typeof payload.message !== 'string') {
        res.status(400).json({ error: 'الرسالة مطلوبة.' });
        return;
      }

      const formattedHistory = normalizeGeminiHistory(payload.history);
      const cacheKey = buildChatCacheKey(payload, formattedHistory, res.locals.firebaseUser.uid);

      if (!payload.bypassCache) {
        const cached = chatResponseCache.get(cacheKey);
        if (cached) {
          res.json({
            text: cached.text,
            latencyMs: Math.max(1, Date.now() - startedAt),
            memoriesAppliedCount: cached.memoriesAppliedCount,
            model: cached.model,
            cached: true,
          });
          return;
        }
      }

      const ai = getGeminiClient();
      const needsTools = shouldAttachChatTools(payload.message);
      const { systemInstruction, memoriesAppliedCount } = buildChatSystemInstruction(payload, {
        lean: !needsTools,
      });

      let activeModel: string = GEMINI_CHAT_MODEL_CHAIN[0];
      let response: Awaited<ReturnType<ReturnType<GoogleGenAI['chats']['create']>['sendMessage']>> | null = null;
      let lastErr: unknown = null;

      for (const candidateModel of GEMINI_CHAT_MODEL_CHAIN) {
        activeModel = candidateModel;
        let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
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
          const respPromise = chat.sendMessage({ message: payload.message });
          const timeoutPromise = new Promise<never>((_, reject) => {
            timeoutHandle = setTimeout(
              () => reject(new Error('503 UNAVAILABLE: chat_timeout')),
              9_000
            );
          });
          response = await Promise.race([respPromise, timeoutPromise]);
          if (timeoutHandle) clearTimeout(timeoutHandle);
          break;
        } catch (modelErr: unknown) {
          if (timeoutHandle) clearTimeout(timeoutHandle);
          lastErr = modelErr;
          if (isRetryableGeminiError(modelErr)) {
            continue;
          }
          throw modelErr;
        }
      }

      if (!response) {
        throw lastErr ?? new Error('تعذر الاتصال بـ Gemini حالياً.');
      }

      const sanitized = sanitizeGeminiOutputText(response.text ?? '', response.functionCalls ?? []);
      const pendingProposal = extractPendingProposalFromFunctionCalls(sanitized.recoveredFnCalls);
      const latencyMs = Math.max(1, Date.now() - startedAt);
      markGeminiProbeOnline(activeModel, latencyMs);

      if (pendingProposal) {
        res.json({
          text:
            sanitized.cleanText ||
            pendingProposal.summaryAr ||
            'أعددتُ التعديلات المطلوبة — راجع التفاصيل وأكد التنفيذ.',
          pendingProposal,
          latencyMs,
          memoriesAppliedCount,
          model: activeModel,
          cached: false,
        });
        return;
      }

      const finalText = sanitized.cleanText;
      if (finalText) {
        chatResponseCache.set(cacheKey, {
          text: finalText,
          memoriesAppliedCount,
          model: activeModel,
        });
      }

      res.json({
        text: finalText,
        latencyMs,
        memoriesAppliedCount,
        model: activeModel,
        cached: false,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: formatFriendlyGeminiErrorAr(err) });
    }
  });
}

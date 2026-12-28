import type { Express } from 'express';
import { ThinkingLevel } from '@google/genai';
import { getGeminiClient } from '../config';
import { requireFirebaseAuth } from '../security';
import {
  geminiHttpLimiter,
  getGeminiProbeCache,
  markGeminiProbeOnline,
  setGeminiProbeCache,
} from './geminiShared';

const GENERIC_OFFLINE_ERROR = 'تعذر الاتصال بخدمة Gemini حالياً.';

export function registerGeminiStatusRoutes(app: Express): void {
  // Real Gemini connectivity & latency probe (fast 5s timeout, 5m healthy cache, transient tolerance)
  app.get(
    '/api/gemini/status',
    requireFirebaseAuth,
    geminiHttpLimiter.middleware,
    async (req, res) => {
    const forceProbe = req.query.probe === '1' || req.query.force === '1';
    const hasKey = Boolean(process.env.GEMINI_API_KEY);
    if (!hasKey) {
      res.status(503).json({
        ok: false,
        connected: false,
        status: 'offline',
        model: 'gemini-3.1-flash-lite',
        latencyMs: 0,
        checkedAtIso: new Date().toISOString(),
        error: 'مفتاح Gemini API غير مهيأ في إعدادات الخادم (Settings > Secrets).',
      });
      return;
    }

    const nowMs = Date.now();
    const cachedProbe = getGeminiProbeCache();
    if (!forceProbe && cachedProbe && cachedProbe.expiresAtMs > nowMs) {
      const { expiresAtMs: _ignore, ...cachedPayload } = cachedProbe;
      res.json(cachedPayload);
      return;
    }

    const startedAt = Date.now();
    const probeModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
    let lastErrMsg = 'تعذر الاتصال بخدمة Gemini.';
    let sawTransientError = false;

    for (const modelName of probeModels) {
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      try {
        const ai = getGeminiClient();
        const probePromise = ai.models.generateContent({
          model: modelName,
          contents: 'جاهز؟ أجب بكلمة واحدة.',
          config:
            modelName === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : undefined,
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(
            () => reject(new Error('PROBE_TIMEOUT: استغرق فحص Gemini أكثر من 5 ثوانٍ')),
            5_000
          );
        });
        const probeRes = await Promise.race([probePromise, timeoutPromise]);
        if (timeoutHandle) clearTimeout(timeoutHandle);

        const latencyMs = Math.max(1, Date.now() - startedAt);
        const connected = Boolean((probeRes.text ?? '').trim().length > 0);
        if (connected) {
          markGeminiProbeOnline(modelName, latencyMs);
          const { expiresAtMs: _ignore, ...payload } = getGeminiProbeCache()!;
          res.json(payload);
          return;
        }
      } catch (err: unknown) {
        if (timeoutHandle) clearTimeout(timeoutHandle);
        lastErrMsg = err instanceof Error ? err.message : 'تعذر الاتصال بخدمة Gemini.';
        const isAuthFailure =
          lastErrMsg.includes('API_KEY_INVALID') ||
          lastErrMsg.includes('PERMISSION_DENIED') ||
          lastErrMsg.includes('403');
        if (isAuthFailure) {
          sawTransientError = false;
          break;
        }
        sawTransientError = true;
      }
    }

    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (sawTransientError) {
      const degradedPayload = {
        ok: true,
        connected: true,
        status: 'degraded' as const,
        model: 'gemini-3.1-flash-lite',
        latencyMs,
        checkedAtIso: new Date().toISOString(),
        error: 'ضغط مؤقت على Gemini — إعادة الاتصال التلقائي نشطة ويمكنك الإرسال مباشرة.',
      };
      setGeminiProbeCache({
        ...degradedPayload,
        expiresAtMs: Date.now() + 20_000,
      });
      res.json(degradedPayload);
      return;
    }

    console.error('[geminiStatus] probe failed:', lastErrMsg);
    const statusPayload = {
      ok: false,
      connected: false,
      status: 'offline' as const,
      model: 'gemini-3.1-flash-lite',
      latencyMs,
      checkedAtIso: new Date().toISOString(),
      error: GENERIC_OFFLINE_ERROR,
    };
    setGeminiProbeCache({
      ...statusPayload,
      expiresAtMs: Date.now() + 10_000,
    });
    res.status(502).json(statusPayload);
    }
  );
}

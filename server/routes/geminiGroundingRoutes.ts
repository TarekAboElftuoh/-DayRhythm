import { TIME_ZONE_HEADER } from '../config/time';
import type { Express } from 'express';
import { requireFirebaseAuth } from '../security';
import { formatFriendlyGeminiErrorAr, geminiHttpLimiter, startSse } from './geminiShared';
import type { GroundingInput } from './geminiGroundingShared';
import { runMapsQuery } from './geminiMapsQuery';
import { runSearchQuery } from './geminiSearchQuery';

export function registerGeminiGroundingRoutes(app: Express): void {
  // 4A. Streaming Google Maps Grounding Endpoint (SSE + TTL/LRU Cache + Native Maps + Live Photon/OSM Fallback)
  app.post('/api/maps/stream', requireFirebaseAuth, geminiHttpLimiter.middleware, async (req, res) => {
    const startedAt = Date.now();
    const input = (req.body ?? {}) as GroundingInput;
    input.timeZone = req.get(TIME_ZONE_HEADER) || input.timeZone;
    if (!input.query || typeof input.query !== 'string') {
      res.status(400).json({ error: 'استعلام الخرائط مطلوب.' });
      return;
    }

    const writeEvent = startSse(res);
    try {
      const result = await runMapsQuery(input.query, input, startedAt, {
        stream: true,
        emit: writeEvent,
        isAborted: () => res.writableEnded,
      });
      writeEvent({ type: 'done', ...result });
      res.end();
    } catch (err: unknown) {
      writeEvent({ type: 'error', error: formatFriendlyGeminiErrorAr(err) });
      res.end();
    }
  });

  // 4B. Google Maps Grounding Endpoint JSON Fallback (with TTL/LRU Cache)
  app.post('/api/maps', requireFirebaseAuth, geminiHttpLimiter.middleware, async (req, res) => {
    const startedAt = Date.now();
    try {
      const input = (req.body ?? {}) as GroundingInput;
      input.timeZone = req.get(TIME_ZONE_HEADER) || input.timeZone;
      if (!input.query || typeof input.query !== 'string') {
        res.status(400).json({ error: 'استعلام الخرائط مطلوب.' });
        return;
      }
      const result = await runMapsQuery(input.query, input, startedAt, {
        stream: false,
        emit: () => undefined,
        isAborted: () => false,
      });
      res.json(result);
    } catch (err: unknown) {
      res.status(500).json({ error: formatFriendlyGeminiErrorAr(err) });
    }
  });

  // 5A. Streaming Google Search Grounding Endpoint (SSE + TTL/LRU Cache + Live Multi-Source Fallback)
  app.post('/api/search/stream', requireFirebaseAuth, geminiHttpLimiter.middleware, async (req, res) => {
    const startedAt = Date.now();
    const input = (req.body ?? {}) as GroundingInput;
    input.timeZone = req.get(TIME_ZONE_HEADER) || input.timeZone;
    if (!input.query || typeof input.query !== 'string') {
      res.status(400).json({ error: 'استعلام البحث مطلوب.' });
      return;
    }

    const writeEvent = startSse(res);
    try {
      const result = await runSearchQuery(input.query, input, startedAt, {
        stream: true,
        emit: writeEvent,
        isAborted: () => res.writableEnded,
      });
      writeEvent({ type: 'done', ...result });
      res.end();
    } catch (err: unknown) {
      writeEvent({ type: 'error', error: formatFriendlyGeminiErrorAr(err) });
      res.end();
    }
  });

  // 5B. Google Search Grounding Endpoint JSON Fallback (with TTL/LRU Cache)
  app.post('/api/search', requireFirebaseAuth, geminiHttpLimiter.middleware, async (req, res) => {
    const startedAt = Date.now();
    try {
      const input = (req.body ?? {}) as GroundingInput;
      input.timeZone = req.get(TIME_ZONE_HEADER) || input.timeZone;
      if (!input.query || typeof input.query !== 'string') {
        res.status(400).json({ error: 'استعلام البحث مطلوب.' });
        return;
      }
      const result = await runSearchQuery(input.query, input, startedAt, {
        stream: false,
        emit: () => undefined,
        isAborted: () => false,
      });
      res.json(result);
    } catch (err: unknown) {
      res.status(500).json({ error: formatFriendlyGeminiErrorAr(err) });
    }
  });
}

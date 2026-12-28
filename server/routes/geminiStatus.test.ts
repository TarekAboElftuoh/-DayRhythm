import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Express, Request, Response } from 'express';

const generateContentMock = vi.fn();

vi.mock('../config', () => ({
  getGeminiClient: () => ({
    models: {
      generateContent: generateContentMock,
    },
  }),
}));

vi.mock('../security', () => ({
  requireFirebaseAuth: vi.fn((_req, _res, next) => next()),
  createRateLimiter: () => ({
    middleware: vi.fn((_req, _res, next) => next()),
  }),
}));

import { requireFirebaseAuth } from '../security';
import { geminiHttpLimiter, setGeminiProbeCache } from './geminiShared';
import { registerGeminiStatusRoutes } from './geminiStatus';

type RouteHandler = (req: Request, res: Response) => Promise<void> | void;

function createMockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('registerGeminiStatusRoutes', () => {
  const prevKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    setGeminiProbeCache(null);
    process.env.GEMINI_API_KEY = 'test-key';
  });

  afterEach(() => {
    setGeminiProbeCache(null);
    if (prevKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('gates GET /api/gemini/status with Firebase auth and HTTP rate limiter', () => {
    const get = vi.fn();
    registerGeminiStatusRoutes({ get } as unknown as Express);

    expect(get).toHaveBeenCalledTimes(1);
    const [path, authMw, rateMw, handler] = get.mock.calls[0];
    expect(path).toBe('/api/gemini/status');
    expect(authMw).toBe(requireFirebaseAuth);
    expect(rateMw).toBe(geminiHttpLimiter.middleware);
    expect(typeof handler).toBe('function');
  });

  it('sanitizes 502 error response and logs raw upstream error server-side only', async () => {
    const get = vi.fn();
    registerGeminiStatusRoutes({ get } as unknown as Express);
    const handler = get.mock.calls[0][3] as RouteHandler;

    const secretDetail = 'API_KEY_INVALID: internal-project-12345-leak';
    generateContentMock.mockRejectedValueOnce(new Error(secretDetail));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = createMockRes();
    await handler(
      { query: { force: '1' } } as unknown as Request,
      res as unknown as Response
    );

    expect(res.statusCode).toBe(502);
    const payload = res.body as { ok: boolean; status: string; error: string };
    expect(payload.ok).toBe(false);
    expect(payload.status).toBe('offline');
    expect(payload.error).not.toContain('API_KEY_INVALID');
    expect(payload.error).not.toContain('internal-project-12345-leak');
    expect(errSpy).toHaveBeenCalledWith('[geminiStatus] probe failed:', secretDetail);
    errSpy.mockRestore();
  });
});

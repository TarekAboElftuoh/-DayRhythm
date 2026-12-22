import { describe, expect, it } from 'vitest';
import worker, { extractBearerToken, SPIRC_WS_SUBPROTOCOL, timingSafeEqual } from './index';
import type { Env } from './cluster_do';

function makeEnv(authToken?: string): { env: Env; forwarded: Request[] } {
  const forwarded: Request[] = [];
  const env = {
    AUTH_TOKEN: authToken,
    CLUSTER_DO: {
      idFromName: (name: string) => ({ name }) as unknown as DurableObjectId,
      get: () =>
        ({
          fetch: async (req: Request) => {
            forwarded.push(req);
            return Response.json({ ok: true, forwarded: true });
          },
        }) as unknown as DurableObjectStub,
    } as unknown as DurableObjectNamespace,
  };
  return { env, forwarded };
}

describe('Spirc Sync Broker mandatory auth enforcement (High #2)', () => {
  it('allows public /health and OPTIONS preflight without credentials', async () => {
    const { env } = makeEnv(undefined);
    const health = await worker.fetch(new Request('https://broker.test/health'), env);
    expect(health.status).toBe(200);

    const opt = await worker.fetch(new Request('https://broker.test/state?uid=u1', { method: 'OPTIONS' }), env);
    expect(opt.status).toBe(204);
    expect(opt.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
    expect(opt.headers.get('Access-Control-Allow-Headers')).toContain('Sec-WebSocket-Protocol');
  });

  it('fails closed with 403 when worker AUTH_TOKEN secret is missing or blank', async () => {
    for (const badSecret of [undefined, '', '   ']) {
      const { env, forwarded } = makeEnv(badSecret);
      const res = await worker.fetch(
        new Request('https://broker.test/state?uid=u1', {
          headers: { Authorization: 'Bearer anything' },
        }),
        env,
      );
      expect(res.status).toBe(403);
      expect(forwarded).toHaveLength(0);
    }
  });

  it('rejects uid-only, query-string token, and wrong token requests with 401', async () => {
    const { env, forwarded } = makeEnv('super-secret-token-123');

    const uidOnly = await worker.fetch(new Request('https://broker.test/state?uid=u1'), env);
    expect(uidOnly.status).toBe(401);

    const queryToken = await worker.fetch(
      new Request('https://broker.test/state?uid=u1&token=super-secret-token-123'),
      env,
    );
    expect(queryToken.status).toBe(401);

    const wrongBearer = await worker.fetch(
      new Request('https://broker.test/state?uid=u1', {
        headers: { Authorization: 'Bearer wrong-token' },
      }),
      env,
    );
    expect(wrongBearer.status).toBe(401);

    const wrongProto = await worker.fetch(
      new Request('https://broker.test/ws?uid=u1', {
        headers: { 'Sec-WebSocket-Protocol': `${SPIRC_WS_SUBPROTOCOL}, bearer.wrong-token` },
      }),
      env,
    );
    expect(wrongProto.status).toBe(401);
    expect(forwarded).toHaveLength(0);
  });

  it('accepts valid Authorization Bearer header and forwards to ClusterDO', async () => {
    const { env, forwarded } = makeEnv('super-secret-token-123');
    const res = await worker.fetch(
      new Request('https://broker.test/state?uid=u1', {
        headers: { Authorization: 'Bearer super-secret-token-123' },
      }),
      env,
    );
    expect(res.status).toBe(200);
    expect(forwarded).toHaveLength(1);
  });

  it('accepts valid Sec-WebSocket-Protocol bearer token for browser WebSockets', async () => {
    const secret = 'tok/with+special=chars';
    const { env, forwarded } = makeEnv(secret);
    const req = new Request('https://broker.test/ws?uid=u1', {
      headers: {
        Upgrade: 'websocket',
        'Sec-WebSocket-Protocol': `${SPIRC_WS_SUBPROTOCOL}, bearer.${encodeURIComponent(secret)}`,
      },
    });
    expect(extractBearerToken(req)).toBe(secret);
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(forwarded).toHaveLength(1);
  });

  it('compares tokens in constant time', () => {
    expect(timingSafeEqual('abc123', 'abc123')).toBe(true);
    expect(timingSafeEqual('abc123', 'abc124')).toBe(false);
    expect(timingSafeEqual('abc123', 'abc1234')).toBe(false);
    expect(timingSafeEqual('', '')).toBe(false);
  });
});

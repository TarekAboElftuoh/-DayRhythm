import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { SPIRC_WS_SUBPROTOCOL } from './index';
import { resetKeyCacheForTests } from './firebaseAuth';
import type { Env } from './cluster_do';

const PROJECT = 'test-project';
const RSA = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
let trusted: CryptoKeyPair;
let stranger: CryptoKeyPair;
let jwk: JsonWebKey;
const fetchKeys = vi.fn<() => Promise<Response>>();

const b64 = (data: string | ArrayBuffer) =>
  Buffer.from(typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)).toString('base64url');

async function sign(claims: Record<string, unknown> = {}, opts: { key?: CryptoKey; kid?: string; alg?: string } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: opts.alg ?? 'RS256', kid: opts.kid ?? 'k1', typ: 'JWT' }));
  const body = b64(JSON.stringify({
    aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, sub: 'u1',
    iat: now - 10, auth_time: now - 10, exp: now + 3600, ...claims,
  }));
  const sig = await crypto.subtle.sign(RSA.name, opts.key ?? trusted.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64(sig)}`;
}

function makeEnv(projectId: string | undefined = PROJECT) {
  const rooms: string[] = [];
  const env = {
    FIREBASE_PROJECT_ID: projectId,
    CLUSTER_DO: {
      idFromName: (name: string) => ({ name }),
      get: (id: { name: string }) => ({
        fetch: async () => {
          rooms.push(id.name);
          return Response.json({ ok: true });
        },
      }),
    },
  } as unknown as Env;
  return { env, rooms };
}

const call = (env: Env, path: string, token?: string) =>
  worker.fetch(new Request(`https://broker.test${path}`, token ? { headers: { Authorization: `Bearer ${token}` } } : {}), env);

beforeAll(async () => {
  trusted = (await crypto.subtle.generateKey(RSA, true, ['sign', 'verify'])) as CryptoKeyPair;
  stranger = (await crypto.subtle.generateKey(RSA, true, ['sign', 'verify'])) as CryptoKeyPair;
  jwk = (await crypto.subtle.exportKey('jwk', trusted.publicKey)) as JsonWebKey;
});
beforeEach(() => {
  resetKeyCacheForTests();
  fetchKeys.mockReset().mockImplementation(async () =>
    Response.json({ keys: [{ ...jwk, kid: 'k1' }] }, { headers: { 'cache-control': 'public, max-age=20000' } }));
  vi.stubGlobal('fetch', fetchKeys);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('broker auth: Firebase ID token', () => {
  it('allows /health and OPTIONS without credentials', async () => {
    const { env } = makeEnv();
    expect((await call(env, '/health')).status).toBe(200);
    const opt = await worker.fetch(new Request('https://broker.test/state', { method: 'OPTIONS' }), env);
    expect(opt.status).toBe(204);
    expect(opt.headers.get('Access-Control-Allow-Headers')).toContain('Sec-WebSocket-Protocol');
  });

  it('rejects a missing, malformed or query-string token with 401', async () => {
    const { env, rooms } = makeEnv();
    const good = await sign();
    expect((await call(env, '/state?uid=u1')).status).toBe(401);
    expect((await call(env, '/state?uid=u1', 'not-a-jwt')).status).toBe(401);
    expect((await call(env, '/state?uid=u1', 'a.b.c')).status).toBe(401);
    expect((await call(env, `/state?uid=u1&token=${good}`)).status).toBe(401);
    expect(rooms).toEqual([]);
  });

  it('rejects wrong claims, a foreign signature and other algorithms with 401', async () => {
    const { env, rooms } = makeEnv();
    const now = Math.floor(Date.now() / 1000);
    const bad = await Promise.all([
      sign({ exp: now - 1 }), sign({ exp: undefined }), sign({ iat: now + 600 }), sign({ aud: 'other' }),
      sign({ iss: 'https://securetoken.google.com/other' }), sign({ sub: '' }), sign({ sub: undefined }),
      sign({}, { key: stranger.privateKey }), sign({}, { kid: 'unknown' }), sign({}, { alg: 'none' }), sign({}, { alg: 'HS256' }),
    ]);
    for (const token of bad) expect((await call(env, '/state?uid=u1', token)).status).toBe(401);
    expect(rooms).toEqual([]);
  });

  it('takes the room from the token and refuses any other uid', async () => {
    const { env, rooms } = makeEnv();
    const token = await sign();
    for (const path of ['/state?uid=victim', '/ws/victim', '/ws/victim?uid=u1', '/state?uid=u1&uid=victim']) {
      expect((await call(env, path, token)).status).toBe(403);
    }
    expect(rooms).toEqual([]);
    expect((await call(env, '/state', token)).status).toBe(200);
    expect((await call(env, '/state?uid=u1', token)).status).toBe(200);
    expect(rooms).toEqual(['u1', 'u1']);
  });

  it('accepts the token as a WebSocket subprotocol', async () => {
    const { env, rooms } = makeEnv();
    const res = await worker.fetch(new Request('https://broker.test/ws?uid=u1', {
      headers: { 'Sec-WebSocket-Protocol': `${SPIRC_WS_SUBPROTOCOL}, bearer.${encodeURIComponent(await sign())}` },
    }), env);
    expect(res.status).toBe(200);
    expect(rooms).toEqual(['u1']);
  });

  it('answers 503, not 401, while Google keys are unreachable, and 500 without a project id', async () => {
    const token = await sign();
    fetchKeys.mockRejectedValueOnce(new Error('down'));
    expect((await call(makeEnv().env, '/state', token)).status).toBe(503);
    expect((await call(makeEnv(' ').env, '/state', token)).status).toBe(500);
  });

  it('caches keys, throttles unknown key ids and picks up a rotated key', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    const { env } = makeEnv();
    await call(env, '/state', await sign());
    await call(env, '/state', await sign());
    for (let i = 0; i < 5; i++) await call(env, '/state', await sign({}, { kid: `junk${i}` }));
    expect(fetchKeys).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 61_000);
    fetchKeys.mockResolvedValueOnce(Response.json({ keys: [{ ...jwk, kid: 'k2' }] }));
    expect((await call(env, '/state', await sign({}, { kid: 'k2' }))).status).toBe(200);
  });
});

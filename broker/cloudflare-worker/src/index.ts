import { ClusterDO, Env } from './cluster_do';

export { ClusterDO };

const SPIRC_WS_SUBPROTOCOL = 'dayrhythm-spirc';
const BEARER_PROTOCOL_PREFIX = 'bearer.';
const encoder = new TextEncoder();

export function timingSafeEqual(a: string, b: string): boolean {
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const len = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < len; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0 && aBytes.length > 0;
}

export function extractBearerToken(request: Request): string {
  const auth = request.headers.get('Authorization')?.trim() ?? '';
  if (/^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, '').trim();
  }
  const protoHeader = request.headers.get('Sec-WebSocket-Protocol') ?? '';
  if (protoHeader) {
    for (const raw of protoHeader.split(',')) {
      const part = raw.trim();
      if (part.toLowerCase().startsWith(BEARER_PROTOCOL_PREFIX)) {
        const encoded = part.slice(BEARER_PROTOCOL_PREFIX.length).trim();
        try {
          return decodeURIComponent(encoded);
        } catch {
          return '';
        }
      }
    }
  }
  return '';
}

function resolveUid(url: URL): string | null {
  const q = url.searchParams.get('uid');
  if (q && q.trim()) return q.trim();
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length >= 2 && (parts[0] === 'ws' || parts[0] === 'state')) {
    return decodeURIComponent(parts[1]);
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, Sec-WebSocket-Protocol',
        },
      });
    }
    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'dayrhythm-spirc-broker' });
    }

    const expected = env.AUTH_TOKEN?.trim() ?? '';
    if (!expected) {
      return new Response('Broker auth not configured', { status: 403 });
    }

    const presented = extractBearerToken(request);
    if (!presented || !timingSafeEqual(presented, expected)) {
      return new Response('Unauthorized', { status: 401 });
    }

    const uid = resolveUid(url);
    if (!uid) {
      return new Response('Missing uid query parameter', { status: 400 });
    }

    const id = env.CLUSTER_DO.idFromName(uid);
    const stub = env.CLUSTER_DO.get(id);
    const resp = await stub.fetch(request);
    if (resp.status === 101) return resp;
    const out = new Response(resp.body, resp);
    out.headers.set('Access-Control-Allow-Origin', '*');
    return out;
  },
};

export { SPIRC_WS_SUBPROTOCOL };

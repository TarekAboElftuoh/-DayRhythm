import { ClusterDO, Env, TOKEN_EXPIRY_HEADER } from './cluster_do';
import { InvalidTokenError, tokenExpiryMs, verifyFirebaseIdToken } from './firebaseAuth';

export { ClusterDO };

const SPIRC_WS_SUBPROTOCOL = 'dayrhythm-spirc';
const BEARER_PROTOCOL_PREFIX = 'bearer.';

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

/** Every uid the caller put in the URL. They select nothing: each must equal the verified one. */
function claimedUids(url: URL): string[] {
  const claimed = url.searchParams.getAll('uid').map((q) => q.trim()).filter(Boolean);
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length >= 2 && (parts[0] === 'ws' || parts[0] === 'state')) {
    try {
      claimed.push(decodeURIComponent(parts[1]));
    } catch {
      claimed.push(parts[1]);
    }
  }
  return claimed;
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

    const projectId = env.FIREBASE_PROJECT_ID?.trim() ?? '';
    if (!projectId) return new Response('Broker auth not configured', { status: 500 });

    let uid: string;
    try {
      uid = await verifyFirebaseIdToken(extractBearerToken(request), projectId);
    } catch (err) {
      // 503 lets clients retry; 401 tells them to wait for a new token.
      return err instanceof InvalidTokenError
        ? new Response('Unauthorized', { status: 401 })
        : new Response('Token keys unavailable', { status: 503 });
    }
    const allowed = (env.ALLOWED_UIDS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
    if (allowed.length > 0 && !allowed.includes(uid)) return new Response('Account not allowed', { status: 403 });
    if (claimedUids(url).some((claimed) => claimed !== uid)) {
      return new Response('Token does not match uid', { status: 403 });
    }

    const id = env.CLUSTER_DO.idFromName(uid);
    const stub = env.CLUSTER_DO.get(id);
    const forwarded = new Request(request);
    forwarded.headers.set(TOKEN_EXPIRY_HEADER, String(tokenExpiryMs(extractBearerToken(request))));
    const resp = await stub.fetch(forwarded);
    if (resp.status === 101) return resp;
    const out = new Response(resp.body, resp);
    out.headers.set('Access-Control-Allow-Origin', '*');
    return out;
  },
};

export { SPIRC_WS_SUBPROTOCOL };

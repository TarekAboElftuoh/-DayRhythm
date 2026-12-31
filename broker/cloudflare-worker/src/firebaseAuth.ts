/** Firebase ID token verification (RS256) with Web Crypto only. The verified `sub` is the only source of a uid. */

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEFAULT_KEY_TTL_MS = 60 * 60_000;
/** An unknown `kid` may refetch the keys at most this often, so junk tokens cannot flood Google. */
const MIN_REFETCH_MS = 60_000;
const CLOCK_SKEW_SEC = 60;

/** The token itself is bad: the client must bring a new one (401). */
export class InvalidTokenError extends Error {}
/** Google's keys are unreachable: not the client's fault (503), so it may simply retry. */
export class KeysUnavailableError extends Error {}

type SigningJwk = JsonWebKey & { kid?: string };
let keyCache: { keys: Map<string, SigningJwk>; fetchedAt: number; expiresAt: number } | null = null;

export function resetKeyCacheForTests(): void {
  keyCache = null;
}

async function fetchKeys(now: number): Promise<Map<string, SigningJwk>> {
  let res: Response;
  let body: { keys?: SigningJwk[] };
  try {
    res = await fetch(JWKS_URL);
    if (!res.ok) throw new Error(`status ${res.status}`);
    body = await res.json();
  } catch (err) {
    throw new KeysUnavailableError(`Firebase keys unavailable: ${String(err)}`);
  }
  const keys = new Map<string, SigningJwk>();
  for (const key of body.keys ?? []) if (key.kid) keys.set(key.kid, key);
  if (keys.size === 0) throw new KeysUnavailableError('Firebase key set is empty');
  const maxAge = /max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '');
  keyCache = { keys, fetchedAt: now, expiresAt: now + (maxAge ? Number(maxAge[1]) * 1000 : DEFAULT_KEY_TTL_MS) };
  return keys;
}

async function signingKey(kid: string, now: number): Promise<SigningJwk> {
  const cached = keyCache;
  if (cached && now < cached.expiresAt) {
    const hit = cached.keys.get(kid);
    if (hit) return hit;
    if (now - cached.fetchedAt < MIN_REFETCH_MS) throw new InvalidTokenError('unknown key id');
  }
  const key = (await fetchKeys(now)).get(kid);
  if (!key) throw new InvalidTokenError('unknown key id');
  return key;
}

function base64UrlBytes(segment: string): Uint8Array<ArrayBuffer> {
  const bin = atob(segment.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJson(segment: string): Record<string, unknown> {
  const value: unknown = JSON.parse(new TextDecoder().decode(base64UrlBytes(segment)));
  if (!value || typeof value !== 'object') throw new Error('not an object');
  return value as Record<string, unknown>;
}

/** Returns the uid of a valid token. Throws InvalidTokenError or KeysUnavailableError otherwise. */
export async function verifyFirebaseIdToken(token: string, projectId: string, now = Date.now()): Promise<string> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new InvalidTokenError('malformed token');
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  let signature: Uint8Array<ArrayBuffer>;
  try {
    header = decodeJson(parts[0]);
    claims = decodeJson(parts[1]);
    signature = base64UrlBytes(parts[2]);
  } catch {
    throw new InvalidTokenError('malformed token');
  }

  // Claims first: an expired or foreign token never costs a key fetch.
  const { exp, iat, auth_time: authTime, aud, iss, sub } = claims;
  const nowSec = Math.floor(now / 1000);
  if (typeof exp !== 'number' || exp <= nowSec) throw new InvalidTokenError('expired');
  if (typeof iat !== 'number' || iat > nowSec + CLOCK_SKEW_SEC) throw new InvalidTokenError('issued in the future');
  if (typeof authTime === 'number' && authTime > nowSec + CLOCK_SKEW_SEC) throw new InvalidTokenError('bad auth_time');
  if (aud !== projectId || iss !== `https://securetoken.google.com/${projectId}`) {
    throw new InvalidTokenError('wrong project');
  }
  if (typeof sub !== 'string' || !sub || sub.length > 128) throw new InvalidTokenError('missing subject');
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new InvalidTokenError('unsupported algorithm');

  const jwk = await signingKey(header.kid, now);
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signed))) {
    throw new InvalidTokenError('bad signature');
  }
  return sub;
}

/** `exp` of a token that {@link verifyFirebaseIdToken} already accepted, in milliseconds; 0 when unreadable. */
export function tokenExpiryMs(token: string): number {
  try {
    const body = (token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const exp = (JSON.parse(atob(body.padEnd(Math.ceil(body.length / 4) * 4, '='))) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

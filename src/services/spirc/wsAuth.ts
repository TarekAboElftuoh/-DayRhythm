export const SPIRC_WS_SUBPROTOCOL = 'dayrhythm-spirc';
export const SPIRC_AUTH_PROTOCOL_PREFIX = 'bearer.';

/** A fixed token, or a provider asked before every connect. `forceRefresh` = the last handshake was refused. */
export type SpircAuthToken = string | ((forceRefresh: boolean) => Promise<string | null>);

export function buildSpircAuthHeaders(authToken?: string): Record<string, string> {
  const token = (authToken ?? '').trim();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function buildSpircWsProtocols(authToken?: string): string[] | undefined {
  const token = (authToken ?? '').trim();
  if (!token) return undefined;
  return [SPIRC_WS_SUBPROTOCOL, `${SPIRC_AUTH_PROTOCOL_PREFIX}${encodeURIComponent(token)}`];
}

export function toWsUrl(base: string, uid: string): string {
  const clean = base.trim().replace(/\/+$/, '');
  const wsProto = clean.startsWith('https://')
    ? clean.replace(/^https:\/\//, 'wss://')
    : clean.startsWith('http://')
      ? clean.replace(/^http:\/\//, 'ws://')
      : clean.startsWith('ws://') || clean.startsWith('wss://')
        ? clean
        : `wss://${clean}`;
  return `${wsProto}/ws?uid=${encodeURIComponent(uid)}`;
}

export function spircBrokerHost(base: string): string {
  try {
    return new URL(toWsUrl(base, '')).host;
  } catch {
    return base;
  }
}

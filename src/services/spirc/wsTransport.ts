export const SPIRC_PONG_TIMEOUT_MS = 5_000;
export const SPIRC_MAX_BACKOFF_MS = 10_000;
export const SPIRC_WS_SUBPROTOCOL = 'dayrhythm-spirc';
export const SPIRC_AUTH_PROTOCOL_PREFIX = 'bearer.';

export interface SpircTransport {
  isOpen: () => boolean;
  sendBytes: (bytes: Uint8Array) => boolean;
  close: () => void;
}

interface CreateSpircTransportOpts {
  workerBaseUrl: string;
  uid: string;
  authToken?: string;
  onOpen: () => void;
  onBinary: (bytes: Uint8Array) => void;
}

export function getConfiguredSpircAuthToken(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return (env?.VITE_SPIRC_AUTH_TOKEN ?? '').trim();
}

export function buildSpircAuthHeaders(authToken?: string): Record<string, string> {
  const token = (authToken ?? getConfiguredSpircAuthToken()).trim();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function buildSpircWsProtocols(authToken?: string): string[] | undefined {
  const token = (authToken ?? getConfiguredSpircAuthToken()).trim();
  if (!token) return undefined;
  return [SPIRC_WS_SUBPROTOCOL, `${SPIRC_AUTH_PROTOCOL_PREFIX}${encodeURIComponent(token)}`];
}

function toWsUrl(base: string, uid: string): string {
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

/** Manages WebSocket connection, heartbeat ping/pong, exponential backoff, visibility/online resume, and native frame bridge. */
export function createSpircTransport({
  workerBaseUrl,
  uid,
  authToken,
  onOpen,
  onBinary,
}: CreateSpircTransportOpts): SpircTransport {
  let ws: WebSocket | null = null;
  let closed = false;
  let retryMs = 1500;
  let retryTimer: number | null = null;
  let pingTimer: number | null = null;
  let pongTimeoutTimer: number | null = null;

  const clearHeartbeat = () => {
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
    if (pongTimeoutTimer !== null) {
      window.clearTimeout(pongTimeoutTimer);
      pongTimeoutTimer = null;
    }
  };

  const connect = () => {
    if (closed || !workerBaseUrl || !uid) return;
    try {
      const wsUrl = toWsUrl(workerBaseUrl, uid);
      const protocols = buildSpircWsProtocols(authToken);
      const socket = protocols ? new WebSocket(wsUrl, protocols) : new WebSocket(wsUrl);
      clearHeartbeat();
      ws = socket;
      const isCurrent = () => !closed && ws === socket;
      socket.binaryType = 'arraybuffer';
      socket.onopen = () => {
        if (!isCurrent()) return;
        retryMs = 1500;
        clearHeartbeat();
        pingTimer = window.setInterval(() => {
          if (!isCurrent() || socket.readyState !== WebSocket.OPEN) return;
          try {
            socket.send('ping');
            if (pongTimeoutTimer !== null) window.clearTimeout(pongTimeoutTimer);
            pongTimeoutTimer = window.setTimeout(() => {
              if (!isCurrent()) return;
              pongTimeoutTimer = null;
              try {
                socket.close();
              } catch {
                // ignore
              }
            }, SPIRC_PONG_TIMEOUT_MS);
          } catch {
            // ignore
          }
        }, 20_000);
        onOpen();
      };
      socket.onmessage = (ev) => {
        if (!isCurrent()) return;
        if (pongTimeoutTimer !== null) {
          window.clearTimeout(pongTimeoutTimer);
          pongTimeoutTimer = null;
        }
        if (!(ev.data instanceof ArrayBuffer)) return;
        onBinary(new Uint8Array(ev.data));
      };
      socket.onclose = () => {
        if (!isCurrent()) return;
        clearHeartbeat();
        ws = null;
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          const timer = window.setTimeout(() => {
            if (retryTimer !== timer || ws !== null || closed) return;
            retryTimer = null;
            connect();
          }, retryMs);
          retryTimer = timer;
          retryMs = Math.min(SPIRC_MAX_BACKOFF_MS, retryMs * 2);
        }
      };
      socket.onerror = () => {
        if (!isCurrent()) return;
        clearHeartbeat();
        socket.close();
      };
    } catch {
      // ignore socket errors
    }
  };

  // Resume (network back / tab visible): drop pending backoff and reconnect now if the socket is dead.
  const resume = () => {
    if (closed) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    retryMs = 1500;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    connect();
  };

  const onVisibility = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') resume();
  };

  // Native background service (Android) forwards raw frames here while the WebView is alive.
  const onNativeFrame = (ev: Event) => {
    try {
      if (closed) return;
      const detail: unknown = ev instanceof CustomEvent ? ev.detail : undefined;
      if (!detail || typeof detail !== 'object' || !('uid' in detail) || detail.uid !== uid) return;
      if (!('socketUrl' in detail) || typeof detail.socketUrl !== 'string') return;
      const source = new URL(detail.socketUrl);
      const target = new URL(toWsUrl(workerBaseUrl, uid));
      if (source.origin !== target.origin || source.pathname !== target.pathname) return;
      if (!('bytes' in detail) || typeof detail.bytes !== 'string') return;
      const b64 = detail.bytes;
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      onBinary(bytes);
    } catch {
      // ignore malformed native frame
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', resume);
    window.addEventListener('dayrhythm:spirc-frame', onNativeFrame);
    document.addEventListener('visibilitychange', onVisibility);
  }

  connect();

  return {
    isOpen: () => ws !== null && ws.readyState === WebSocket.OPEN,
    sendBytes: (bytes) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(bytes.buffer as ArrayBuffer);
      return true;
    },
    close: () => {
      closed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', resume);
        window.removeEventListener('dayrhythm:spirc-frame', onNativeFrame);
        document.removeEventListener('visibilitychange', onVisibility);
      }
      clearHeartbeat();
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
      ws = null;
    },
  };
}

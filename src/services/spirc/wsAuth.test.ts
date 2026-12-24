import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildSpircAuthHeaders,
  buildSpircWsProtocols,
  connectSpircCluster,
  SPIRC_AUTH_PROTOCOL_PREFIX,
  SPIRC_WS_SUBPROTOCOL,
} from '../spircClient';

class CapturingWs {
  static OPEN = 1;
  static CONNECTING = 0;
  static calls: Array<{ url: string; protocols?: string | string[] }> = [];
  readyState = 0;
  binaryType = '';
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: unknown = null;
  onerror: unknown = null;
  constructor(url: string, protocols?: string | string[]) {
    CapturingWs.calls.push({ url, protocols });
  }
  send() {}
  close() {
    this.readyState = 3;
  }
}

describe('Spirc client auth header and WebSocket protocol wiring (High #2)', () => {
  beforeEach(() => {
    CapturingWs.calls = [];
    vi.stubGlobal('WebSocket', CapturingWs);
    vi.stubGlobal('window', {
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: () => {},
      removeEventListener: () => {},
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('ignores legacy web build tokens for both transports', () => {
    vi.stubEnv('VITE_SPIRC_AUTH_TOKEN', 'obsolete');
    expect(buildSpircAuthHeaders()).toEqual({});
    expect(buildSpircWsProtocols()).toBeUndefined();
  });

  it('builds Authorization Bearer header when token is provided and omits when empty', () => {
    expect(buildSpircAuthHeaders('my-secret-token')).toEqual({
      Authorization: 'Bearer my-secret-token',
    });
    expect(buildSpircAuthHeaders('   ')).toEqual({});
  });

  it('builds Sec-WebSocket-Protocol subprotocols without putting token in URL', () => {
    const protocols = buildSpircWsProtocols('tok+1/2=3');
    expect(protocols).toEqual([
      SPIRC_WS_SUBPROTOCOL,
      `${SPIRC_AUTH_PROTOCOL_PREFIX}${encodeURIComponent('tok+1/2=3')}`,
    ]);
    expect(buildSpircWsProtocols('')).toBeUndefined();
  });

  it('wires configured authToken onto WebSocket protocols and never leaks it in query string', () => {
    const handle = connectSpircCluster(
      'https://broker.example.workers.dev',
      'user-42',
      'client-1',
      () => {},
      false,
      'broker-secret-xyz',
    );
    expect(CapturingWs.calls).toHaveLength(1);
    expect(CapturingWs.calls[0].url).toBe('wss://broker.example.workers.dev/ws?uid=user-42');
    expect(CapturingWs.calls[0].url).not.toContain('broker-secret-xyz');
    expect(CapturingWs.calls[0].protocols).toEqual([
      SPIRC_WS_SUBPROTOCOL,
      `${SPIRC_AUTH_PROTOCOL_PREFIX}broker-secret-xyz`,
    ]);
    handle.close();
  });
});

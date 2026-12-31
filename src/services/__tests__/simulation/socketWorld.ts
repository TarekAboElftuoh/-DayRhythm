/** Stand-ins for the socket, storage and browser events the sync code touches. Test support only. */
import { vi } from 'vitest';
import { decodeSpircFrame, encodeSpircFrame, type SpircFrame } from '../../spirc/codec';

export class MockSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static instances: MockSocket[] = [];
  static last = () => MockSocket.instances[MockSocket.instances.length - 1];
  readyState = 0;
  binaryType = '';
  sent: SpircFrame[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((ev: { data: ArrayBuffer }) => void) | null = null;
  onerror: unknown = null;
  constructor(public url: string) { MockSocket.instances.push(this); }
  send(data: unknown) { if (data instanceof ArrayBuffer) this.sent.push(decodeSpircFrame(new Uint8Array(data))); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  receiveBytes(bytes: Uint8Array) { this.onmessage?.({ data: new Uint8Array(bytes).buffer }); }
  receive(frame: Partial<SpircFrame>) {
    this.receiveBytes(encodeSpircFrame({
      version: 2, action: 1, entityKind: 0, entityId: '', clientId: 'peer', opId: 'x',
      lamportSeq: 1, timestampMs: 1, deleted: false, payload: new Uint8Array(0), ...frame,
    }));
  }
}

export function installSocketWorld() {
  const mem = new Map<string, string>();
  const listeners = new Map<string, Set<() => void>>();
  const nav = { onLine: true };
  MockSocket.instances = [];
  vi.stubGlobal('WebSocket', MockSocket);
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
  });
  vi.stubGlobal('window', {
    setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a),
    clearTimeout: (id: number) => clearTimeout(id),
    setInterval: (...a: Parameters<typeof setInterval>) => setInterval(...a),
    clearInterval: (id: number) => clearInterval(id),
    addEventListener: (type: string, fn: () => void) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn),
    removeEventListener: (type: string, fn: () => void) => void listeners.get(type)?.delete(fn),
  });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} });
  return {
    mem,
    setOnline: (online: boolean) => {
      nav.onLine = online;
      listeners.get(online ? 'online' : 'offline')?.forEach((fn) => fn());
    },
  };
}

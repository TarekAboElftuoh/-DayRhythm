import { afterEach, expect, it, vi } from 'vitest';
import { createSpircTransport } from './wsTransport';

const sockets: Socket[] = [];
class Socket {
  static CONNECTING = 0;
  static OPEN = 1;
  readyState = Socket.CONNECTING;
  onopen?: () => void;
  onmessage?: (event: { data: ArrayBuffer }) => void;
  onclose?: () => void;
  onerror?: () => void;
  send = vi.fn();

  constructor() { sockets.push(this); }
  open() { this.readyState = Socket.OPEN; this.onopen?.(); }
  close() { this.readyState = 2; }
  finishClose() { this.readyState = 3; this.onclose?.(); }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sockets.length = 0;
});

function setup() {
  vi.useFakeTimers();
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    setTimeout, clearTimeout, setInterval, clearInterval,
  }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('WebSocket', Socket);
  const onBinary = vi.fn();
  const transport = createSpircTransport({
    workerBaseUrl: 'https://example.test', uid: 'user', onOpen: vi.fn(), onBinary,
  });
  sockets[0].open();
  return { transport, onBinary };
}

it('keeps the resumed socket and heartbeat after late events from the closing socket', () => {
  const { transport, onBinary } = setup();
  const old = sockets[0];
  old.close();
  document.dispatchEvent(new Event('visibilitychange'));
  const current = sockets[1];
  current.open();
  old.onmessage?.({ data: new ArrayBuffer(1) });
  old.onerror?.();
  old.finishClose();

  expect(transport.isOpen()).toBe(true);
  expect(transport.sendBytes(new Uint8Array([1]))).toBe(true);
  vi.advanceTimersByTime(20_000);
  expect(current.send).toHaveBeenCalledWith('ping');
  current.onmessage?.({ data: new Uint8Array([2]).buffer });
  expect(onBinary).toHaveBeenCalledExactlyOnceWith(new Uint8Array([2]));
  vi.advanceTimersByTime(6_000);
  expect(transport.isOpen()).toBe(true);
  expect(sockets).toHaveLength(2);
  transport.close();
});

it('cancels backoff on resume and still retries a real disconnect', () => {
  const { transport } = setup();
  sockets[0].finishClose();
  window.dispatchEvent(new Event('online'));
  sockets[1].open();
  vi.advanceTimersByTime(2_000);
  expect(sockets).toHaveLength(2);
  sockets[1].finishClose();
  vi.advanceTimersByTime(1_500);
  expect(sockets).toHaveLength(3);
  transport.close();
});

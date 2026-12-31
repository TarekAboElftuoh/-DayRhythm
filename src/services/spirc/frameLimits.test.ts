import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPIRC_ACTION, decodeSpircFrame, encodeSpircFrame, textEncoder, type SpircFrame } from './codec';
import { connectSpircCluster } from './cluster';
import { SPIRC_MAX_PAYLOAD_BYTES } from './outbound';

class MockWs {
  static OPEN = 1;
  static instances: MockWs[] = [];
  readyState = 0;
  binaryType = '';
  sent: SpircFrame[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((ev: { data: ArrayBuffer }) => void) | null = null;
  onerror: unknown = null;
  constructor() { MockWs.instances.push(this); }
  send(data: unknown) { if (data instanceof ArrayBuffer) this.sent.push(decodeSpircFrame(new Uint8Array(data))); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  receive(frame: SpircFrame) {
    const b = encodeSpircFrame(frame);
    this.onmessage?.({ data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer });
  }
}

const mem = new Map<string, string>();
const PENDING = 'dayrhythm_spirc_pending_ops_u1';
const pendingIds = () => (JSON.parse(mem.get(PENDING) ?? '[]') as { entityId: string }[]).map((o) => o.entityId);
const connect = () => {
  const handle = connectSpircCluster('https://broker.test', 'u1', 'me', () => {});
  const socket = MockWs.instances[MockWs.instances.length - 1];
  socket.open();
  return { handle, socket };
};
const writes = (s: MockWs) => s.sent.filter((f) => f.action !== SPIRC_ACTION.CATCHUP).map((f) => f.entityId);
/** A habit whose JSON is exactly `bytes` UTF-8 bytes; `ch` picks the character width. */
const habitOf = (bytes: number, ch = 'a') => {
  const room = bytes - textEncoder.encode(JSON.stringify({ n: '' })).length;
  const width = textEncoder.encode(ch).length;
  return { n: ch.repeat(Math.floor(room / width)) + 'a'.repeat(room % width) };
};

beforeEach(() => {
  vi.useFakeTimers();
  MockWs.instances = [];
  mem.clear();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('WebSocket', MockWs);
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
  vi.stubGlobal('window', {
    setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a),
    clearTimeout: (id: number) => clearTimeout(id),
    setInterval: (...a: Parameters<typeof setInterval>) => setInterval(...a),
    clearInterval: (id: number) => clearInterval(id),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Spirc size cap', () => {
  it('sends a payload at the limit and refuses one byte more, counting UTF-8 bytes', () => {
    const { handle, socket } = connect();
    expect(handle.sendEntity('habit', 'fit', habitOf(SPIRC_MAX_PAYLOAD_BYTES, 'م'))).toBe(true);
    expect(handle.sendEntity('habit', 'big', habitOf(SPIRC_MAX_PAYLOAD_BYTES + 1, 'م'))).toBe(false);
    expect(writes(socket)).toEqual(['habit:fit']);
    expect(pendingIds()).toEqual(['habit:fit']);
  });

  it('drops the older queued write of an entity whose newer value is over the limit', () => {
    const { handle } = connect();
    handle.sendEntity('habit', 'h', { n: 'old' });
    handle.sendEntity('habit', 'h', habitOf(SPIRC_MAX_PAYLOAD_BYTES + 1));
    handle.close();
    expect(writes(connect().socket)).toEqual([]);
  });

  it('removes an already stuck oversized op on reconnect and replays the rest', () => {
    const op = (id: string, payloadJson: string, hlc: number) =>
      ({ entityId: `habit:${id}`, entityKind: 6, opId: `op-${id}`, hlc, timestampMs: 1, deleted: false, payloadJson });
    mem.set(PENDING, JSON.stringify([op('big', JSON.stringify(habitOf(SPIRC_MAX_PAYLOAD_BYTES + 1)), 1), op('ok', '{}', 2)]));
    expect(writes(connect().socket)).toEqual(['habit:ok']);
    expect(pendingIds()).toEqual(['habit:ok']);
  });

  it('stops replaying an op the broker rejects, and only that op', () => {
    const { handle, socket } = connect();
    handle.sendEntity('habit', 'a', { n: 'a' });
    handle.sendEntity('habit', 'b', { n: 'b' });
    const sent = socket.sent.find((f) => f.entityId === 'habit:a')!;
    socket.receive({ ...sent, action: SPIRC_ACTION.NACK, clientId: 'reject:too_large', payload: new Uint8Array(0) });
    socket.close();
    vi.advanceTimersByTime(1500);
    const next = MockWs.instances[1];
    next.open();
    expect(writes(next)).toEqual(['habit:b']);
  });

  it('does not send an oversized shared state frame', () => {
    const { handle, socket } = connect();
    expect(handle.sendJsonState('state_v3', 1, SPIRC_ACTION.UPSERT, habitOf(SPIRC_MAX_PAYLOAD_BYTES + 1))).toBe(false);
    expect(writes(socket)).toEqual([]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPIRC_ACTION, SPIRC_ENTITY, decodeSpircFrame, encodeSpircFrame, textEncoder, type SpircFrame } from './codec';
import { connectSpircCluster } from './cluster';
import { MAX_APPLY_ATTEMPTS } from './applyCursor';

class MockWs {
  static OPEN = 1;
  static CONNECTING = 0;
  static instances: MockWs[] = [];
  readyState = 0;
  binaryType = '';
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((ev: { data: ArrayBuffer }) => void) | null = null;
  onerror: unknown = null;
  constructor(public url: string) { MockWs.instances.push(this); }
  send(_data?: ArrayBuffer) {}
  close() { this.readyState = 3; this.onclose?.(); }
  receive(frame: Partial<SpircFrame>) {
    const bytes = encodeSpircFrame({
      version: 2, action: SPIRC_ACTION.UPSERT, entityKind: 0, entityId: 'habit:a', clientId: 'peer', opId: 'op-a',
      lamportSeq: 1000, timestampMs: 1, deleted: false, payload: textEncoder.encode('{"v":1}'), ...frame,
    });
    this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer });
  }
}

const mem = new Map<string, string>();
const cursor = () => Number(mem.get('dayrhythm_spirc_last_server_seq_v2_w.test_uid') ?? 0);
const b = { entityId: 'habit:b', opId: 'op-b', lamportSeq: 2000 };

beforeEach(() => {
  vi.useFakeTimers();
  MockWs.instances = [];
  mem.clear();
  vi.stubGlobal('WebSocket', MockWs);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
  });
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
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function connect() {
  const apply = vi.fn();
  const handle = connectSpircCluster('https://w.test', 'uid', 'me', apply);
  return { apply, handle, ws: MockWs.instances[0] };
}

it('never writes shared state on the HLC scale after a native frame carried one', () => {
  const { handle, ws } = connect();
  const sent: Uint8Array[] = [];
  ws.readyState = 1;
  ws.send = (data?: ArrayBuffer) => { if (data) sent.push(new Uint8Array(data)); };
  ws.receive({ version: 1, action: SPIRC_ACTION.BATTERY_TELEMETRY, entityId: 'phone_battery', lamportSeq: Date.now() * 1000 + 7 });
  handle.sendJsonState('state_v3', SPIRC_ENTITY.STATE_V3, SPIRC_ACTION.UPSERT, { a: 1 });
  expect(decodeSpircFrame(sent[0]).lamportSeq).toBeLessThan(1e14);
});

describe('spirc cursor advances only after apply', () => {
  it('advances on success', () => {
    const { apply, handle, ws } = connect();
    ws.receive({ serverSeq: 5 });
    expect(apply).toHaveBeenCalledTimes(1);
    expect(cursor()).toBe(5);
    expect(handle.applyFailures()).toBe(0);
  });

  it('holds on a throw and applies the same frame when redelivered', () => {
    const { apply, handle, ws } = connect();
    apply.mockImplementationOnce(() => { throw new Error('apply'); });
    ws.receive({ serverSeq: 5 });
    expect(cursor()).toBe(0);
    expect(handle.applyFailures()).toBe(1);
    ws.receive({ serverSeq: 5 });
    expect(apply).toHaveBeenCalledTimes(2);
    expect(cursor()).toBe(5);
  });

  it('holds when the payload cannot be parsed', () => {
    const { handle, ws } = connect();
    ws.receive({ serverSeq: 5, payload: textEncoder.encode('{bad') });
    expect(cursor()).toBe(0);
    expect(handle.applyFailures()).toBe(1);
  });

  it('never lets a later success pass the failed frame, then catches up', () => {
    const { apply, ws } = connect();
    apply.mockImplementationOnce(() => { throw new Error('apply'); });
    ws.receive({ serverSeq: 5 });
    ws.receive({ ...b, serverSeq: 9 });
    expect(cursor()).toBe(4);
    ws.receive({ serverSeq: 5 });
    expect(cursor()).toBe(9);
  });

  it('releases the hold when a newer row for the same entity also keeps failing', () => {
    const { apply, ws } = connect();
    apply.mockImplementation(() => { throw new Error('apply'); });
    ws.receive({ serverSeq: 5 });
    for (let i = 0; i < MAX_APPLY_ATTEMPTS; i += 1) ws.receive({ serverSeq: 9, lamportSeq: 1001, opId: 'op-a2' });
    expect(cursor()).toBe(9);
  });

  it('gives up on a frame that keeps failing', () => {
    const { apply, handle, ws } = connect();
    apply.mockImplementation(() => { throw new Error('apply'); });
    for (let i = 0; i < MAX_APPLY_ATTEMPTS; i += 1) ws.receive({ serverSeq: 5 });
    expect(handle.applyFailures()).toBe(MAX_APPLY_ATTEMPTS);
    expect(cursor()).toBe(5);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SPIRC_ACTION,
  buildEntityId,
  decodeSpircFrame,
  encodeSpircFrame,
  parseEntityId,
  textDecoder,
  textEncoder,
  type SpircFrame,
} from './codec';
import { connectSpircCluster } from './cluster';
import { packHlc } from './hlc';

class MockWs {
  static OPEN = 1;
  static CONNECTING = 0;
  static instances: MockWs[] = [];
  readyState = 0;
  binaryType = '';
  sent: SpircFrame[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((ev: { data: ArrayBuffer }) => void) | null = null;
  onerror: unknown = null;
  constructor(public url: string) {
    MockWs.instances.push(this);
  }
  send(data: unknown) {
    if (data instanceof ArrayBuffer) this.sent.push(decodeSpircFrame(new Uint8Array(data)));
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(frame: Partial<SpircFrame>) {
    const full: SpircFrame = {
      version: 2, action: SPIRC_ACTION.UPSERT, entityKind: 0, entityId: '', clientId: 'peer', opId: 'x',
      lamportSeq: 1, timestampMs: 1, deleted: false, payload: new Uint8Array(0), ...frame,
    };
    const b = encodeSpircFrame(full);
    this.onmessage?.({ data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer });
  }
}

const mem = new Map<string, string>();
const last = () => MockWs.instances[MockWs.instances.length - 1];
const json = (o: unknown) => textEncoder.encode(JSON.stringify(o));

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
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('entity ids + v2 codec', () => {
  it('builds and parses entity ids; legacy ids are not entities', () => {
    expect(buildEntityId('habit', 'h1')).toBe('habit:h1');
    expect(buildEntityId('completion', '2026-01-02:blk:9')).toBe('completion:2026-01-02:blk:9');
    expect(buildEntityId('travel', '')).toBe('travel');
    expect(parseEntityId('completion:2026-01-02:blk:9')).toEqual({ name: 'completion', id: '2026-01-02:blk:9' });
    expect(parseEntityId('travel')).toEqual({ name: 'travel', id: '' });
    expect(parseEntityId('state_v3')).toBeNull();
    expect(parseEntityId('alarm_trigger')).toBeNull();
    expect(parseEntityId('bogus:1')).toBeNull();
  });

  it('round-trips serverSeq (field 11) and v2 control actions', () => {
    const f = decodeSpircFrame(
      encodeSpircFrame({
        version: 2, action: SPIRC_ACTION.ACK, entityKind: 6, entityId: 'habit:1', clientId: 'c', opId: 'o',
        lamportSeq: packHlc(1_800_000_000_000, 3), timestampMs: 5, deleted: false, payload: new Uint8Array(0), serverSeq: 42,
      })
    );
    expect([f.version, f.action, f.serverSeq, f.lamportSeq]).toEqual([2, 7, 42, packHlc(1_800_000_000_000, 3)]);
  });
});

describe('cluster v2: sendEntity / ACK / NACK / CATCHUP', () => {
  it('replays from zero for a new account projection even if a previous session consumed rows', () => {
    mem.set('dayrhythm_spirc_last_server_seq_v2_x_u1', '17');
    const receive = vi.fn();
    const handle = connectSpircCluster('https://x', 'u1', 'cid-a', receive, true);
    last().open();
    expect(last().sent[0].action).toBe(SPIRC_ACTION.CATCHUP);
    expect(last().sent[0].serverSeq ?? 0).toBe(0);
    last().receive({ entityId: 'habit:own', opId: 'catchup', clientId: 'cid-a', payload: json({ id: 'own' }) });
    expect(receive).toHaveBeenCalledOnce();
    handle.close();
  });

  it('sends CATCHUP (not FULL_SYNC) with the persisted cursor and replays pending verbatim', () => {
    mem.set('dayrhythm_spirc_last_server_seq_v2_x_u1', '17');
    const h = connectSpircCluster('https://x', 'u1', 'cid-a', () => {});
    expect(h.sendEntity('habit', 'h1', { id: 'h1', title: 'x' })).toBe(false); // offline → queued
    const ws = last();
    ws.open();
    expect(ws.sent[0].action).toBe(SPIRC_ACTION.CATCHUP);
    expect(ws.sent[0].serverSeq).toBe(17);
    const op = ws.sent[1];
    expect(op.entityId).toBe('habit:h1');
    expect(op.version).toBe(2);
    expect(JSON.parse(textDecoder.decode(op.payload))).toEqual({ id: 'h1', title: 'x' });
    // reconnect before ACK → identical opId + HLC (never re-stamped)
    ws.close();
    vi.advanceTimersByTime(2000);
    const ws2 = last();
    ws2.open();
    const replay = ws2.sent[1];
    expect([replay.opId, replay.lamportSeq]).toEqual([op.opId, op.lamportSeq]);
    h.close();
  });

  it('ACK (carrying our own clientId, empty payload) drains the pending queue', () => {
    const h = connectSpircCluster('https://x', 'u1', 'cid-a', () => {});
    const ws = last();
    ws.open();
    h.sendEntity('memory', 'm1', { id: 'm1' });
    const op = ws.sent[ws.sent.length - 1];
    ws.receive({ action: SPIRC_ACTION.ACK, entityId: 'memory:m1', clientId: 'cid-a', opId: op.opId, serverSeq: 5 });
    ws.close();
    vi.advanceTimersByTime(2000);
    const ws2 = last();
    ws2.open();
    expect(ws2.sent.filter((f) => f.entityId === 'memory:m1')).toHaveLength(0);
    h.close();
  });

  it('NACK drops the pending op and applies the decoded winner immediately', () => {
    const got: Array<{ id: string; payload: Record<string, unknown>; deleted: boolean }> = [];
    const h = connectSpircCluster('https://x', 'u1', 'cid-a', (id, _k, payload, f) => got.push({ id, payload, deleted: f.deleted }));
    const ws = last();
    ws.open();
    h.sendEntity('habit', 'h1', { id: 'h1', title: 'mine' });
    const mine = ws.sent[ws.sent.length - 1];
    const winner: SpircFrame = {
      version: 1, action: SPIRC_ACTION.UPSERT, entityKind: 6, entityId: 'habit:h1', clientId: 'peer',
      opId: mine.opId, lamportSeq: mine.lamportSeq + 10, timestampMs: 9, deleted: false, payload: json({ id: 'h1', title: 'theirs' }),
    };
    ws.receive({
      action: SPIRC_ACTION.NACK, entityId: 'habit:h1', clientId: 'peer', opId: mine.opId,
      lamportSeq: winner.lamportSeq, payload: encodeSpircFrame(winner),
    });
    expect(got).toEqual([{ id: 'habit:h1', payload: { id: 'h1', title: 'theirs' }, deleted: false }]);
    ws.close();
    vi.advanceTimersByTime(2000);
    const ws2 = last();
    ws2.open();
    expect(ws2.sent.filter((f) => f.entityId === 'habit:h1')).toHaveLength(0);
    h.close();
  });

  it('rejects stale incoming frames, applies deletes with empty payload, and blocks resurrection', () => {
    const got: Array<[string, boolean]> = [];
    const h = connectSpircCluster('https://x', 'u1', 'cid-a', (id, _k, _p, f) => got.push([id, f.deleted]));
    const ws = last();
    ws.open();
    ws.receive({ entityId: 'task:t1', opId: 'o1', lamportSeq: 100, payload: json({ id: 't1' }) });
    ws.receive({ entityId: 'task:t1', opId: 'o2', lamportSeq: 50, payload: json({ id: 't1', old: true }) }); // stale
    ws.receive({ entityId: 'task:t1', opId: 'o3', lamportSeq: 200, action: SPIRC_ACTION.DELETE_TOMBSTONE, deleted: true });
    ws.receive({ entityId: 'task:t1', opId: 'o4', lamportSeq: 150, payload: json({ id: 't1' }) }); // can't resurrect
    expect(got).toEqual([['task:t1', false], ['task:t1', true]]);
    h.close();
  });

  it('dedupes by opId but never dedupes catchup rows; CATCHUP rows advance the cursor', () => {
    const got: string[] = [];
    const h = connectSpircCluster('https://x', 'u1', 'cid-a', (id) => got.push(id));
    const ws = last();
    ws.open();
    ws.receive({ entityId: 'water:2026-01-01', opId: 'same', lamportSeq: 10, payload: json({ cupsLogged: 1 }) });
    ws.receive({ entityId: 'water:2026-01-01', opId: 'same', lamportSeq: 10, payload: json({ cupsLogged: 1 }) });
    expect(got).toHaveLength(1);
    ws.receive({ entityId: 'habit:a', opId: 'catchup', lamportSeq: 11, serverSeq: 7, payload: json({ id: 'a' }) });
    ws.receive({ entityId: 'habit:b', opId: 'catchup', lamportSeq: 12, serverSeq: 8, payload: json({ id: 'b' }) });
    expect(got).toEqual(['water:2026-01-01', 'habit:a', 'habit:b']);
    expect(mem.get('dayrhythm_spirc_last_server_seq_v2_x_u1')).toBe('8');
    h.close();
  });

  it('own-client frames never reach the callback and cursor is scoped per uid', () => {
    const got: string[] = [];
    mem.set('dayrhythm_spirc_last_server_seq_v2_x_u2', '1');
    const h = connectSpircCluster('https://x', 'u2', 'cid-a', (id) => got.push(id));
    const ws = last();
    ws.open();
    ws.receive({ entityId: 'habit:z', clientId: 'cid-a', opId: 'catchup', lamportSeq: 5, serverSeq: 3, payload: json({ id: 'z' }) });
    expect(got).toEqual([]);
    expect(mem.get('dayrhythm_spirc_last_server_seq_v2_x_u2')).toBe('3');
    expect(mem.get('dayrhythm_spirc_last_server_seq_v2_x_u1')).toBeUndefined();
    h.close();
  });

  it('deleting sends a tombstone with deleted=true and empty payload', () => {
    const h = connectSpircCluster('https://x', 'u1', 'cid-a', () => {});
    const ws = last();
    ws.open();
    h.sendEntity('habit', 'h1', null);
    const f = ws.sent[ws.sent.length - 1];
    expect([f.entityId, f.deleted, f.action, f.payload.length]).toEqual(['habit:h1', true, SPIRC_ACTION.DELETE_TOMBSTONE, 0]);
    h.close();
  });
});

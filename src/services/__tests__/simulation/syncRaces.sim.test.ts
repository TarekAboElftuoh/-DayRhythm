import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPersistQueue } from '../../cloudState/persistQueue';
import { connectSpircCluster } from '../../spirc/cluster';
import { SPIRC_ACTION, decodeSpircFrame, encodeSpircFrame, textDecoder, textEncoder, type SpircFrame } from '../../spirc/codec';
import { packHlc } from '../../spirc/hlc';
import { installSocketWorld, MockSocket } from './socketWorld';

let world: ReturnType<typeof installSocketWorld>;
beforeEach(() => { vi.useFakeTimers(); world = installSocketWorld(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const connect = (apply = vi.fn()) => ({ apply, handle: connectSpircCluster('https://b.example', 'u1', 'me', apply) });
const edits = (s: MockSocket) => s.sent.filter((f) => f.action === SPIRC_ACTION.UPSERT || f.action === SPIRC_ACTION.DELETE_TOMBSTONE);
const text = (f: SpircFrame) => textDecoder.decode(f.payload);

describe('offline bursts and reconnects', () => {
  it('replays one op per entity, the latest, in edit order, also after a restart', () => {
    const { handle } = connect();
    for (let i = 0; i < 20; i++) handle.sendEntity('habit', 'h1', { n: i });
    handle.sendEntity('habit', 'h2', { n: 1 });
    handle.sendEntity('habit', 'h1', null);
    handle.close();
    connect();
    MockSocket.last().open();
    const sent = edits(MockSocket.last());
    expect(sent.map((f) => [f.entityId, f.deleted])).toEqual([['habit:h2', false], ['habit:h1', true]]);
  });

  it('an older catch-up row cannot undo an edit still waiting for its ACK', () => {
    const { apply, handle } = connect();
    handle.sendEntity('habit', 'h1', { title: 'mine' });
    MockSocket.last().open();
    MockSocket.last().receive({ entityId: 'habit:h1', opId: 'catchup', lamportSeq: packHlc(Date.now() - 60_000, 0), serverSeq: 3 });
    expect(apply).not.toHaveBeenCalled();
    expect(edits(MockSocket.last()).map(text)).toEqual(['{"title":"mine"}']);
  });

  it('the same frame delivered twice and out of order applies once, newest wins', () => {
    const { apply } = connect();
    MockSocket.last().open();
    const at = (ms: number) => packHlc(Date.now() + ms, 0);
    const newer = { entityId: 'habit:h1', opId: 'b', lamportSeq: at(10), payload: textEncoder.encode('{"v":2}') };
    MockSocket.last().receive(newer);
    MockSocket.last().receive(newer);
    MockSocket.last().receive({ entityId: 'habit:h1', opId: 'a', lamportSeq: at(5), payload: textEncoder.encode('{"v":1}') });
    expect(apply.mock.calls.map((c) => c[2])).toEqual([{ v: 2 }]);
  });

  it('random, truncated and non-JSON frames never throw and never block the next good one', () => {
    const { apply, handle } = connect();
    MockSocket.last().open();
    let seed = 7;
    const byte = () => (seed = (seed * 1103515245 + 12345) % 2147483648) >> 16 & 0xff;
    for (let i = 0; i < 300; i++) MockSocket.last().receiveBytes(Uint8Array.from({ length: i % 40 }, byte));
    const good = encodeSpircFrame({ version: 2, action: 1, entityKind: 6, entityId: 'habit:x', clientId: 'peer', opId: 'k',
      lamportSeq: packHlc(Date.now(), 0), timestampMs: 1, deleted: false, payload: textEncoder.encode('{') });
    MockSocket.last().receiveBytes(good.slice(0, good.length - 1));
    MockSocket.last().receiveBytes(good);
    apply.mockClear();
    MockSocket.last().receive({ entityId: 'habit:y', opId: 'z', lamportSeq: packHlc(Date.now(), 1), payload: textEncoder.encode('{"ok":1}') });
    expect(apply).toHaveBeenCalledTimes(1);
    expect(handle.applyFailures()).toBeGreaterThan(0);
    expect(() => decodeSpircFrame(new Uint8Array([0xff, 0xff]))).toThrow();
  });

  it('a corrupt stored queue or cursor starts clean', () => {
    world.mem.set('dayrhythm_spirc_pending_ops_u1', '{not json');
    world.mem.set('dayrhythm_spirc_last_server_seq_v2_b.example_u1', 'NaN');
    const { handle } = connect();
    MockSocket.last().open();
    expect(edits(MockSocket.last())).toEqual([]);
    expect(handle.sendEntity('habit', 'h', {})).toBe(true);
  });
});

describe('Firestore persist queue offline and back online', () => {
  it('sends a burst made offline as one merged write, newest value winning', async () => {
    const write = vi.fn<(patch: Record<string, number>) => Promise<boolean>>(async () => true);
    const queue = createPersistQueue<Record<string, number>>({ write });
    world.setOnline(false);
    for (let i = 0; i < 50; i++) void queue.enqueue({ a: i, [`k${i % 3}`]: i });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(write).not.toHaveBeenCalled();
    world.setOnline(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(write.mock.calls).toEqual([[{ a: 49, k0: 48, k1: 49, k2: 47 }]]);
    queue.dispose();
  });

  it('an edit made while a failing write is in flight beats the retried batch', async () => {
    let fail: (ok: boolean) => void = () => {};
    const write = vi.fn<(patch: Record<string, number>) => Promise<boolean>>()
      .mockImplementationOnce(() => new Promise((resolve) => { fail = resolve; }))
      .mockResolvedValue(true);
    const queue = createPersistQueue<Record<string, number>>({ write });
    void queue.enqueue({ a: 1, b: 1 });
    await vi.advanceTimersByTimeAsync(500);
    void queue.enqueue({ a: 2 });
    fail(false);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(write.mock.calls.at(-1)).toEqual([{ a: 2, b: 1 }]);
    queue.dispose();
  });
});

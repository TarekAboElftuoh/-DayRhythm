/** Audit P2-4: two open tabs share one stored queue and must not erase each other's unsent edits. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSpircQueueStore, type PendingEntityOp } from './pendingQueue';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

const op = (entityId: string, opId: string, hlc: number): PendingEntityOp =>
  ({ entityId, entityKind: 1, opId, hlc, timestampMs: hlc, deleted: false, payloadJson: '{}' });
const tab = () => createSpircQueueStore('u1', { brokerHost: 'broker.test' });
/** What a tab opened now would still send. */
const unsent = () => tab().sortedPending().map((o) => o.opId);

it('keeps the edits of both tabs', () => {
  const a = tab();
  const b = tab();
  a.setPending(op('med:1', 'a1', 1));
  b.setPending(op('memory:1', 'b1', 2));
  expect(unsent()).toEqual(['a1', 'b1']);
});

it('an ACK in one tab keeps the other tab\'s edits and stays gone after that tab saves again', () => {
  const a = tab();
  a.setPending(op('med:1', 'a1', 1));
  const b = tab(); // loads a1 too
  b.setPending(op('memory:1', 'b1', 2));
  a.ackOp('med:1', 'a1');
  expect(unsent()).toEqual(['b1']);
  b.setPending(op('memory:2', 'b2', 3));
  expect(unsent()).toEqual(['b1', 'b2']);
});

it('keeps the newer edit of one item, whichever tab saves or is acknowledged last', () => {
  const a = tab();
  const b = tab();
  b.setPending(op('med:1', 'newer', 5));
  a.setPending(op('med:1', 'older', 4));
  expect(unsent()).toEqual(['newer']);
  a.ackOp('med:1', 'older');
  expect(unsent()).toEqual(['newer']);
});

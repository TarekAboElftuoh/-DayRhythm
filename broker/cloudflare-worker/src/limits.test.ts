import { describe, expect, it, vi } from 'vitest';
import { routeWebSocketMessage } from './doSessionRouter';
import { ClusterDoStorage, MAX_ENTITY_ID_LENGTH, MAX_PAYLOAD_BYTES, MAX_ROWS_PER_ACCOUNT } from './doStorage';
import { encodeSpircFrame } from './spirc_wire';

const frame = (entityId: string, payload: Uint8Array) => {
  const bytes = encodeSpircFrame({
    version: 2, action: 1, entityKind: 1, entityId, clientId: 'c', opId: 'o',
    lamportSeq: 1, timestampMs: 1, deleted: false, payload,
  });
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
};

// Native audit P1-14.
describe('broker limits', () => {
  const route = (message: ArrayBuffer, room = true) => {
    const storage = { hasRoomFor: vi.fn(() => room), applyFrame: vi.fn(() => ({ accepted: false, winner: {} })) };
    const ws = { send: vi.fn() };
    routeWebSocketMessage({ getWebSockets: () => [] } as never, storage as never, ws as never, message);
    return storage.applyFrame;
  };

  it('stores nothing oversized and nothing past the row cap', () => {
    expect(route(frame('x'.repeat(MAX_ENTITY_ID_LENGTH + 1), new Uint8Array(1)))).not.toHaveBeenCalled();
    expect(route(frame('a', new Uint8Array(MAX_PAYLOAD_BYTES + 1)))).not.toHaveBeenCalled();
    expect(route(frame('a', new Uint8Array(1)), false)).not.toHaveBeenCalled();
  });

  it('keeps updating known entities when the account is full', () => {
    const storage = (known: boolean) =>
      new ClusterDoStorage({
        storage: {
          sql: {
            exec: (query: string) => (query.includes('COUNT(*)') ? [{ total: MAX_ROWS_PER_ACCOUNT }] : known ? [1] : []),
          },
        },
      } as never);
    expect(storage(true).hasRoomFor('a')).toBe(true);
    expect(storage(false).hasRoomFor('b')).toBe(false);
  });
});

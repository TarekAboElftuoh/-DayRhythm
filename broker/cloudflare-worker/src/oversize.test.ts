import { describe, expect, it, vi } from 'vitest';
import { routeWebSocketMessage } from './doSessionRouter';
import { MAX_ENTITY_ID_LENGTH, MAX_PAYLOAD_BYTES } from './doStorage';
import { decodeSpircFrame, encodeSpircFrame, SPIRC_NACK } from './spirc_wire';

const route = (entityId: string, payloadBytes: number, version = 2) => {
  const bytes = encodeSpircFrame({
    version, action: 1, entityKind: 6, entityId, clientId: 'c', opId: 'op1',
    lamportSeq: 5, timestampMs: 5, deleted: false, payload: new Uint8Array(payloadBytes),
  });
  const storage = { hasRoomFor: vi.fn(() => true), applyFrame: vi.fn(() => ({ accepted: false, winner: {} })) };
  const ws = { send: vi.fn(), close: vi.fn() };
  const peer = { send: vi.fn() };
  const message = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  routeWebSocketMessage({ getWebSockets: () => [ws, peer] } as never, storage as never, ws as never, message);
  return { ws, peer, apply: storage.applyFrame };
};

describe('broker size rejection', () => {
  it.each([
    ['payload', 'habit:a', MAX_PAYLOAD_BYTES + 1, 2, 'reject:too_large'],
    ['whole frame', 'habit:a', MAX_PAYLOAD_BYTES + 8192, 2, 'reject:too_large'],
    ['v1 payload', 'state_v3', MAX_PAYLOAD_BYTES + 1, 1, 'reject:too_large'],
    ['entity id', 'x'.repeat(MAX_ENTITY_ID_LENGTH + 1), 1, 2, 'reject:id_too_long'],
  ])('answers an oversized %s with a NACK and stores nothing', (_name, entityId, size, version, reason) => {
    const { ws, peer, apply } = route(entityId, size, version);
    expect(apply).not.toHaveBeenCalled();
    expect(peer.send).not.toHaveBeenCalled();
    expect(ws.close).not.toHaveBeenCalled();
    const reply = decodeSpircFrame(ws.send.mock.calls[0][0] as Uint8Array);
    expect(reply).toMatchObject({ action: SPIRC_NACK, entityId, opId: 'op1', clientId: reason });
    expect(reply.payload).toHaveLength(0);
  });

  it('accepts a payload exactly at the limit', () => {
    expect(route('habit:a', MAX_PAYLOAD_BYTES).apply).toHaveBeenCalledOnce();
  });
});

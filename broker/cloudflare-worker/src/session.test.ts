import { describe, expect, it, vi } from 'vitest';
import { closeIfExpired, routeWebSocketMessage, sweepExpired } from './doSessionRouter';
import { tokenExpiryMs } from './firebaseAuth';

const socket = (expMs?: number) => ({
  close: vi.fn(),
  send: vi.fn(),
  deserializeAttachment: () => (expMs ? { expMs } : null),
});

describe('broker sessions', () => {
  it('closes a socket whose token has passed, and only that one', () => {
    const old = socket(1_000);
    const live = socket(Date.now() + 60_000);
    const unknown = socket();
    expect(closeIfExpired(old as never)).toBe(true);
    expect(old.close).toHaveBeenCalledWith(1008, 'Token expired');
    expect(closeIfExpired(live as never)).toBe(false);
    expect(closeIfExpired(unknown as never)).toBe(false);
  });

  it('sweeps expired sockets and names the next expiry', () => {
    const old = socket(1_000);
    const soon = socket(5_000);
    const later = socket(9_000);
    expect(sweepExpired([later, old, soon, socket()] as never[], 2_000)).toBe(5_000);
    expect(old.close).toHaveBeenCalled();
    expect(soon.close).not.toHaveBeenCalled();
    expect(sweepExpired([socket()] as never[], 2_000)).toBe(0);
  });

  it('closes on a frame it cannot decode instead of throwing', () => {
    const ws = socket();
    const bad = new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]).buffer;
    expect(() => routeWebSocketMessage({} as never, {} as never, ws as never, bad)).not.toThrow();
    expect(ws.close).toHaveBeenCalledWith(1003, 'Malformed frame');
  });

  it('reads the expiry from a token body', () => {
    const body = Buffer.from(JSON.stringify({ exp: 1_800_000_000 })).toString('base64url');
    expect(tokenExpiryMs(`h.${body}.s`)).toBe(1_800_000_000_000);
    expect(tokenExpiryMs('nonsense')).toBe(0);
  });
});

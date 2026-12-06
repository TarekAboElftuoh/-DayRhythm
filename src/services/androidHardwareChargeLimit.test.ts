import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  enableHardwareChargeLimit, getHardwareChargeLimitResult, requestHardwareChargeLimit, subscribeHardwareChargeLimit,
} from './androidHardwareChargeLimit';

function attachPort() {
  const port: { postMessage: ReturnType<typeof vi.fn>; onmessage: ((event: MessageEvent<unknown>) => void) | null } = {
    postMessage: vi.fn(),
    onmessage: null,
  };
  vi.stubGlobal('window', { DayRhythmChargeLimit: port });
  return port;
}

afterEach(() => vi.unstubAllGlobals());

describe('OxygenOS hardware charge limit messages', () => {
  it('keeps status, selection, and explicit Shizuku authorization separate', () => {
    const port = attachPort();
    requestHardwareChargeLimit(80, false);
    requestHardwareChargeLimit(85, true);
    enableHardwareChargeLimit(90);
    expect(port.postMessage.mock.calls).toEqual([['status:80'], ['apply:85'], ['enable:90']]);
  });

  it('retains native failure details and notifies subscribers of status transitions', () => {
    const port = attachPort();
    const listener = vi.fn();
    const unsubscribe = subscribeHardwareChargeLimit(listener);
    try {
      requestHardwareChargeLimit(95, true);
      for (const status of ['shizuku_not_running', 'shizuku_permission_required', 'failed', 'applied']) {
        const reply = { percent: 95, status, reason: status === 'failed' ? 'Read-back mismatch' : undefined };
        const message = new MessageEvent('message', { data: JSON.stringify(reply) });
        port.onmessage?.(message);
        port.onmessage?.(message);
        expect(getHardwareChargeLimitResult()).toEqual(reply);
      }
      expect(listener).toHaveBeenCalledTimes(4);
    } finally {
      unsubscribe();
    }
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScreenShieldSyncPayload } from '../engines/screenShieldEngine';
import { pushScreenShieldToNative } from './useScreenShieldSyncEffect';

type MockWin = EventTarget & {
  DayRhythmNative?: { syncScreenShield?: (json: string) => void };
  chrome?: { webview?: { postMessage?: (msg: string) => void } };
};

function samplePayload(): ScreenShieldSyncPayload {
  return {
    enabled: true,
    snoozeUntilEpochMs: 0,
    pcGrayscale: true,
    stages: [
      { stage: 1, startEpochMs: 1_000, kelvin: 3400, brightnessPct: 45, grayscale: false, extraDim: false },
      { stage: 2, startEpochMs: 2_000, kelvin: 2200, brightnessPct: 25, grayscale: true, extraDim: false },
      { stage: 3, startEpochMs: 3_000, kelvin: 1650, brightnessPct: 10, grayscale: true, extraDim: true },
      { stage: 0, startEpochMs: 4_000, kelvin: 6500, brightnessPct: 100, grayscale: false, extraDim: false },
    ],
  };
}

describe('pushScreenShieldToNative', () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let mockWin: MockWin;

  beforeEach(() => {
    mockWin = new EventTarget();
    Object.defineProperty(globalThis, 'window', { value: mockWin, configurable: true, writable: true });
  });

  afterEach(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  it('sends frozen JSON contract to Android and Windows bridges and deduplicates identical pushes', () => {
    const syncScreenShield = vi.fn();
    const postMessage = vi.fn();
    mockWin.DayRhythmNative = { syncScreenShield };
    mockWin.chrome = { webview: { postMessage } };

    const ref = { current: '' };
    const payload = samplePayload();

    expect(pushScreenShieldToNative(payload, ref)).toBe(true);
    expect(pushScreenShieldToNative(payload, ref)).toBe(false);

    expect(syncScreenShield).toHaveBeenCalledTimes(1);
    expect(JSON.parse(syncScreenShield.mock.calls[0][0])).toEqual(payload);

    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(JSON.parse(postMessage.mock.calls[0][0])).toEqual({
      type: 'screen-shield-sync',
      ...payload,
    });
  });
});

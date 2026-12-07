import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveSanctuaryState } from '../types/dayrhythm';
import { useSmartChargeAlertEffect, type UseSmartChargeAlertEffectParams } from './useSmartChargeAlertEffect';

const { startAlert, useRef } = vi.hoisted(() => ({
  startAlert: vi.fn(() => ({ playedAudio: true, suppressedBySanctuary: false })),
  useRef: vi.fn(),
}));

vi.mock('react', () => ({
  useEffect: (effect: () => void) => effect(),
  useRef,
}));
vi.mock('../engines/audioEngine', () => ({
  startSmartChargeCompleteAlert: startAlert,
  stopSmartChargeCompleteAlert: vi.fn(),
}));
vi.mock('../services/nativeBridgeTypes', () => ({
  getAndroidBridge: () => undefined,
  getWindowsWebView: () => undefined,
}));

const sleep: ActiveSanctuaryState = { type: 'sleep', labelAr: '', vibrateOnly: false };
const awake: ActiveSanctuaryState = { type: 'none', labelAr: '', vibrateOnly: false };

function makeParams(): UseSmartChargeAlertEffectParams {
  return {
    activeTimeZone: 'Africa/Cairo',
    phoneBattery: { charging: true, levelPct: 90, chargeLimitPct: 90, updatedAtMs: 0, deviceLabel: 'Phone' },
    smartChargeAlertEnabled: true,
    smartChargeKeepUntilUnplugged: false,
    smartChargeAudioActive: false,
    quietMode: 'normal',
    activeSanctuary: sleep,
    phoneChargeNotifiedCycleRef: { current: false },
    persistentAlertRef: { current: null },
    setSmartChargeAudioActive: vi.fn(),
    setPersistentAlert: vi.fn(),
    setPhoneChargeAlertDismissed: vi.fn(),
    showToast: vi.fn(),
  };
}

describe('useSmartChargeAlertEffect', () => {
  beforeEach(() => {
    startAlert.mockClear();
    useRef.mockReturnValue({ current: false });
  });

  it('defers the alert through sanctuary and rings once when sanctuary ends', () => {
    const params = makeParams();
    useSmartChargeAlertEffect(params);
    useSmartChargeAlertEffect(params);

    expect(params.phoneChargeNotifiedCycleRef.current).toBe(false);
    expect(startAlert).not.toHaveBeenCalled();
    expect(params.setPersistentAlert).not.toHaveBeenCalled();
    expect(params.showToast).toHaveBeenCalledTimes(1);

    const afterSanctuary = { ...params, activeSanctuary: awake };
    useSmartChargeAlertEffect(afterSanctuary);
    useSmartChargeAlertEffect(afterSanctuary);

    expect(params.phoneChargeNotifiedCycleRef.current).toBe(true);
    expect(startAlert).toHaveBeenCalledTimes(1);
    expect(params.setPersistentAlert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: expect.stringMatching(/^charge_/) }),
    );
  });
});

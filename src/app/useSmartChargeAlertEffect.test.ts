import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveSanctuaryState } from '../types/dayrhythm';
import { useSmartChargeAlertEffect, type UseSmartChargeAlertEffectParams } from './useSmartChargeAlertEffect';

const { startAlert } = vi.hoisted(() => ({
  startAlert: vi.fn(() => ({ playedAudio: true, suppressedBySanctuary: false })),
}));

vi.mock('react', () => ({
  useEffect: (effect: () => void) => effect(),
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
  });

  it('defers the alert through sanctuary and rings once when sanctuary ends', () => {
    const params = makeParams();
    useSmartChargeAlertEffect(params);
    useSmartChargeAlertEffect(params);

    expect(params.phoneChargeNotifiedCycleRef.current).toBe(false);
    expect(startAlert).not.toHaveBeenCalled();
    expect(params.setPersistentAlert).not.toHaveBeenCalled();
    expect(params.showToast).not.toHaveBeenCalled();

    const afterSanctuary = { ...params, activeSanctuary: awake };
    useSmartChargeAlertEffect(afterSanctuary);
    useSmartChargeAlertEffect(afterSanctuary);

    expect(params.phoneChargeNotifiedCycleRef.current).toBe(true);
    expect(params.showToast).not.toHaveBeenCalled();
    expect(startAlert).toHaveBeenCalledTimes(1);
    expect(params.setPersistentAlert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: expect.stringMatching(/^charge_/) }),
    );
  });

  it('"until unplugged" starts again after a silence cuts it; a one-off alert does not', () => {
    for (const [keep, rings] of [[true, 2], [false, 1]] as const) {
      startAlert.mockClear();
      const params = { ...makeParams(), smartChargeKeepUntilUnplugged: keep, activeSanctuary: awake };
      useSmartChargeAlertEffect(params);
      useSmartChargeAlertEffect({ ...params, smartChargeAudioActive: true, activeSanctuary: sleep });
      useSmartChargeAlertEffect(params);
      useSmartChargeAlertEffect(params);
      expect(startAlert, `keep ${keep}`).toHaveBeenCalledTimes(rings);
    }
  });
});

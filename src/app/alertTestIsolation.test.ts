import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';

const registerActiveAlarm = vi.hoisted(() => vi.fn());
const broadcastAlertTrigger = vi.hoisted(() => vi.fn());

vi.mock('../services/cloudState/alarms', () => ({ registerActiveAlarm }));
vi.mock('../services/cloudState/alertSessions', () => ({ broadcastAlertTrigger }));
vi.mock('../engines/audioEngine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../engines/audioEngine')>()),
  playTaskSignature: vi.fn(() => ({ playedAudio: true, vibrated: false, isContinuous: false })),
}));
vi.mock('../components/pip/types', () => ({ loadCapsulePrefs: () => ({ soundKey: undefined }) }));

import { completeAlertItem, type CompleteAlertDeps } from './completeAlertItem';
import { presentAudioAlert } from './presentAudioAlert';

const water = (patch: Partial<PersistentAlertItem> = {}): PersistentAlertItem => ({
  id: 'alert_x', emoji: '💧', title: 'شرب الماء', sourceLabel: 'ترطيب', time12h: '1:00', category: 'water',
  createdAtMs: 0, durationMs: 60_000, isHydration: true, ...patch,
});

describe('isTest alerts are side-effect free', () => {
  beforeEach(() => { registerActiveAlarm.mockClear(); broadcastAlertTrigger.mockClear(); });

  it('completeAlertItem on a test water alert logs nothing', () => {
    const deps: CompleteAlertDeps = {
      logWater: vi.fn(), confirmMedication: vi.fn(), completeHabit: vi.fn(),
      completeDayTask: vi.fn(), completeGoogleTask: vi.fn(), completeBlock: vi.fn(),
    };
    completeAlertItem(water({ isTest: true }), deps);
    Object.values(deps).forEach((fn) => expect(fn).not.toHaveBeenCalled());
    completeAlertItem(water(), deps);
    expect(deps.logWater).toHaveBeenCalledTimes(1);
  });

  it('presentAudioAlert on a test alert never reaches the cloud or other devices', () => {
    const emitCrossDeviceSync = vi.fn();
    const setPersistentAlert = vi.fn();
    const params = (item: PersistentAlertItem) => ({
      item, sanctuary: { type: 'none' as const, labelAr: '', vibrateOnly: false }, repeatCount: 1 as const,
      lifeProfile: DEFAULT_LIFE_PROFILE,
      firebaseUser: { uid: 'u1', isAnonymous: false } as never, authUser: null, effectiveUid: 'u1',
      clientIdRef: { current: 'c1' }, setActiveAudioAlert: vi.fn(), setPersistentAlert, emitCrossDeviceSync, showToast: vi.fn(),
    });

    presentAudioAlert(params(water({ isTest: true })));
    expect(registerActiveAlarm).not.toHaveBeenCalled();
    expect(broadcastAlertTrigger).not.toHaveBeenCalled();
    expect(emitCrossDeviceSync).not.toHaveBeenCalled();
    expect(setPersistentAlert).toHaveBeenCalledTimes(1);

    presentAudioAlert(params(water()));
    expect(registerActiveAlarm).toHaveBeenCalledTimes(1);
    expect(broadcastAlertTrigger).toHaveBeenCalledTimes(1);
    expect(emitCrossDeviceSync).toHaveBeenCalledTimes(1);
  });
});

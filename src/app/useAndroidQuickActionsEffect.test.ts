import { beforeEach, describe, expect, it, vi } from 'vitest';
import { persistQuickAction, type UseAndroidQuickActionsEffectParams } from './useAndroidQuickActionsEffect';
import { sanitizeVibrateSoundFamilies } from './vibrateSoundFamilies';
import { DEFAULT_VIBRATE_SOUND_FAMILIES } from '../services/nativeBridgeTypes';

function makeParams(overrides: Partial<UseAndroidQuickActionsEffectParams> = {}): UseAndroidQuickActionsEffectParams {
  return {
    activeTimeZone: 'Africa/Cairo',
    firebaseUser: null,
    authUser: null,
    nextMedicationQuick: null,
    clientIdRef: { current: 'c1' },
    persistentAlertRef: { current: null },
    handleLogWaterCup: vi.fn(),
    handleToggleMedication: vi.fn(),
    onCompleteDayTask: vi.fn(),
    onCompleteBlock: vi.fn(),
    handleSnoozeAlert: vi.fn(),
    handleAcknowledgeAudioAlert: vi.fn(),
    triggerTaskAlert: vi.fn(),
    emitCrossDeviceSync: vi.fn(),
    setActiveAudioAlert: vi.fn(),
    setPersistentAlert: vi.fn(),
    setAlarmRinging: vi.fn(),
    setSmartChargeAudioActive: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
});

describe('persistQuickAction taskId-only completion (0A6)', () => {
  it('completes a taskId-only action and returns true only after completion is persisted', async () => {
    localStorage.setItem('dr.dayTasks.v1', JSON.stringify([{ id: 't_only', completed: false }]));
    const onCompleteDayTask = vi.fn((id: string) => {
      localStorage.setItem('dr.dayTasks.v1', JSON.stringify([{ id, completed: true }]));
    });
    const ok = await persistQuickAction(
      { kind: 'task', actionId: 'act_1', taskId: 't_only' },
      makeParams({ onCompleteDayTask }),
    );
    expect(onCompleteDayTask).toHaveBeenCalledWith('t_only');
    expect(ok).toBe(true);
  });

  it('returns false (defers ACK) when taskId completion has not been saved yet', async () => {
    localStorage.setItem('dr.dayTasks.v1', JSON.stringify([{ id: 't_only', completed: false }]));
    const onCompleteDayTask = vi.fn(); // fails to persist
    const ok = await persistQuickAction(
      { kind: 'task', actionId: 'act_2', taskId: 't_only' },
      makeParams({ onCompleteDayTask }),
    );
    expect(onCompleteDayTask).toHaveBeenCalledWith('t_only');
    expect(ok).toBe(false);
  });
});

describe('sanitizeVibrateSoundFamilies (D1)', () => {
  it('defaults to wake + fajr, deduplicates valid families, and preserves explicit empty list', () => {
    expect(sanitizeVibrateSoundFamilies(undefined)).toEqual([...DEFAULT_VIBRATE_SOUND_FAMILIES]);
    expect(sanitizeVibrateSoundFamilies([])).toEqual([]);
    expect(sanitizeVibrateSoundFamilies(['wake', 'fajr', 'invalid', 'wake', 'medication']))
      .toEqual(['wake', 'fajr', 'medication']);
  });
});

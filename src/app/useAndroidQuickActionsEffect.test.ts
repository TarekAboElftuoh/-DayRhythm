import { beforeEach, describe, expect, it, vi } from 'vitest';
import { persistQuickAction, type UseAndroidQuickActionsEffectParams } from './useAndroidQuickActionsEffect';
import { shouldDismissAlarmForQuickAction } from './quickActionAlarmPolicy';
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
  it('defaults to empty (vibrate-only), deduplicates valid families, and preserves explicit empty list', () => {
    expect(DEFAULT_VIBRATE_SOUND_FAMILIES).toEqual([]);
    expect(sanitizeVibrateSoundFamilies(undefined)).toEqual([]);
    expect(sanitizeVibrateSoundFamilies([])).toEqual([]);
    expect(sanitizeVibrateSoundFamilies(['wake', 'fajr', 'invalid', 'wake', 'medication']))
      .toEqual(['wake', 'fajr', 'medication']);
  });
});

describe('persistQuickAction Wave 2 unified routing (2A0)', () => {
  it('routes water_add, med_confirm, and capture_task through the unified handler', async () => {
    const handleLogWaterCup = vi.fn(() => true);
    const handleToggleMedication = vi.fn();
    const onUpsertDayTask = vi.fn();
    const params = makeParams({
      handleLogWaterCup,
      handleToggleMedication,
      onUpsertDayTask,
      nextMedicationQuick: { id: 'med_1', name: 'دواء', doseTime24: '09:00' },
    });

    expect(await persistQuickAction({ actionId: 'w1', kind: 'water_add', source: 'qs_tile', timestampMs: 1_700_000_000_000 }, params)).toBe(true);
    expect(handleLogWaterCup).toHaveBeenCalledWith(expect.objectContaining({ waterOpId: 'w1', source: 'qs_tile' }));

    expect(await persistQuickAction({ actionId: 'm1', kind: 'med_confirm', source: 'shortcut', timestampMs: 1_700_000_000_001 }, params)).toBe(true);
    expect(handleToggleMedication).toHaveBeenCalledWith('med_1', '09:00', expect.objectContaining({ ensureTaken: true }));

    expect(await persistQuickAction({ actionId: 'c1', kind: 'capture_task', text: 'شراء حليب', source: 'share', timestampMs: 1_700_000_000_002 }, params)).toBe(true);
    expect(onUpsertDayTask).toHaveBeenCalledWith(expect.objectContaining({ id: 't_w_c1', title: 'شراء حليب' }));
  });

  it('never dismisses ringing alarms for water_add, capture_task, focus_toggle, quiet_toggle, or early med_confirm (2A0b)', async () => {
    expect(shouldDismissAlarmForQuickAction({ actionId: 'w1', kind: 'water_add', source: 'widget', timestampMs: 1000 })).toBe(false);
    expect(shouldDismissAlarmForQuickAction({ actionId: 'c1', kind: 'capture_task', text: 'مهمة', source: 'overlay', timestampMs: 1000 })).toBe(false);
    expect(shouldDismissAlarmForQuickAction({ actionId: 'f1', kind: 'focus_toggle', source: 'shortcut', timestampMs: 1000 })).toBe(false);
    expect(shouldDismissAlarmForQuickAction({ actionId: 'q1', kind: 'quiet_toggle', source: 'qs_tile', timestampMs: 1000 })).toBe(false);
    expect(shouldDismissAlarmForQuickAction({
      actionId: 'me1', kind: 'med_confirm', source: 'widget', medicationId: 'm1',
      tappedAtMs: 1000, earliestSafeDoseAtMs: 5000, timestampMs: 1000,
    })).toBe(false);
    expect(shouldDismissAlarmForQuickAction({
      actionId: 'mu1', kind: 'med_confirm', source: 'overlay', medicationId: 'm1', undo: true, timestampMs: 1000,
    })).toBe(false);
    // Legacy alert-button actions and safe med_confirm still dismiss their alert
    expect(shouldDismissAlarmForQuickAction({ actionId: 'old_w', kind: 'water', occurrenceKey: 'water_1' })).toBe(true);
    expect(shouldDismissAlarmForQuickAction({
      actionId: 'ms1', kind: 'med_confirm', source: 'native_alert', medicationId: 'm1',
      tappedAtMs: 6000, earliestSafeDoseAtMs: 5000, timestampMs: 6000,
    })).toBe(true);

    const handleToggleMedication = vi.fn();
    const showToast = vi.fn();
    const onToggleQuiet = vi.fn(() => true);
    const onUpsertDayTask = vi.fn();
    const params = makeParams({ handleToggleMedication, showToast, onToggleQuiet, onUpsertDayTask });

    expect(await persistQuickAction({
      actionId: 'me2', kind: 'med_confirm', source: 'widget', medicationId: 'm1',
      tappedAtMs: 1000, earliestSafeDoseAtMs: 5000, timestampMs: 1000,
    }, params)).toBe(true);
    expect(handleToggleMedication).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('الجرعة مبكرة'), 'warning');

    expect(await persistQuickAction({
      actionId: 'q2', kind: 'quiet_toggle', source: 'qs_tile', enabled: true, minutes: 45, timestampMs: 1_700_000_000_003,
    }, params)).toBe(true);
    expect(onToggleQuiet).toHaveBeenCalledWith({ enabled: true, minutes: 45, atMs: 1_700_000_000_003 });

    expect(await persistQuickAction({
      actionId: 'c2', kind: 'capture_task', text: 'إرسال التقرير', source: 'overlay',
      priority: 'high', durationMinutes: 30, timestampMs: 1_700_000_000_004,
    }, params)).toBe(true);
    expect(onUpsertDayTask).toHaveBeenCalledWith(expect.objectContaining({
      id: 't_w_c2', title: 'إرسال التقرير', priority: 'high', durationMin: 30,
    }));
  });
});

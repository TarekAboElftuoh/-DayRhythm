import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAppSettingsPatch, type ApplyAppSettingsCtx } from './applyAppSettingsHelper';
import { buildExactAlarmBatch, type BuildExactAlarmsInput } from './buildExactAlarms';
import { useAppMiscHandlers, type UseAppMiscHandlersParams } from './useAppMiscHandlers';
import { useHydrationHandlers } from './useHydrationHandlers';
import { applyRemoteAlertConfirmation } from './remoteAlertSignals';
import { addCupToDay, emptyHydrationDay } from '../engines/hydration/hydrationDays';
import { useScheduleAndTravelHandlers } from './useScheduleAndTravelHandlers';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import { DEFAULT_DEVICE_SETTINGS } from '../firebase/typesAndDefaults';
import type { HydrationDayLog } from '../types/dayrhythm';

// The hooks under test only define callbacks, so React can be a pass-through.
vi.mock('react', () => ({
  useCallback: <T,>(fn: T) => fn,
  useEffect: (fn: () => void) => void fn(),
  useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, () => undefined],
  useRef: (current: unknown) => ({ current }),
  useMemo: (fn: () => unknown) => fn(),
}));
vi.mock('../firebase', () => ({}));
vi.mock('../hooks/useMedications', () => ({ MEDS_STORAGE_KEY: 'meds' }));
vi.mock('../services/apiClient', () => ({ clearGeminiClientCache: () => undefined, sanitizePersistedChats: (x: unknown) => x }));
vi.mock('../utils/appHelpers', async () => ({
  ...(await vi.importActual<object>('../utils/appHelpers/hydration')),
  STORAGE_KEY: 'state',
}));
vi.mock('../engines/audioEngine', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  playSoftChime: vi.fn(),
  stopContinuousAlert: vi.fn(),
  stopSmartChargeCompleteAlert: vi.fn(),
}));
vi.mock('../engines/hapticsEngine', () => ({ triggerHapticWaveform: vi.fn() }));
vi.mock('../utils/deviceHelpers', () => ({ stopNativeAlerts: vi.fn() }));
vi.mock('../services/spircClient', () => ({ sendEntity: vi.fn() }));
vi.mock('../services/googleOfflineAccess', () => ({ hasPermanentLink: vi.fn(), startPermanentLink: vi.fn() }));

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
});

describe('adhan override setter', () => {
  it('setting true twice stays true', () => {
    let silent = false;
    const { handleToggleAdhanOverrideSilent } = useScheduleAndTravelHandlers({
      travelState: { active: false },
      adhanOverrideSilentRef: { current: false },
      pushToTasksVaultRef: { current: vi.fn() },
      setAdhanOverrideSilent: (u: (prev: boolean) => boolean) => { silent = u(silent); },
    } as never);
    const ctx = { handleToggleAdhanOverrideSilent, showToast: vi.fn() } as unknown as ApplyAppSettingsCtx;

    applyAppSettingsPatch({ adhanSoundInSilent: true }, ctx);
    applyAppSettingsPatch({ adhanSoundInSilent: true }, ctx);
    expect(silent).toBe(true);
    applyAppSettingsPatch({ adhanSoundInSilent: false }, ctx);
    expect(silent).toBe(false);
  });
});

function setupWater(cupsLogged = 0) {
  const today = new Date().toISOString().slice(0, 10);
  const historyRef = {
    current: Array.from({ length: 7 }, (_, i): HydrationDayLog => ({
      dateKey: i === 6 ? today : `day-${i}`,
      labelAr: 'x',
      cupsLogged: i === 6 ? cupsLogged : 0,
      targetCups: 8,
      slots: Array.from({ length: 8 }, (_, slot) => i === 6 && slot < cupsLogged),
    })),
  };
  const push = vi.fn(async () => undefined);
  const driveBackup = vi.fn(async () => true);
  const emitCrossDeviceSync = vi.fn();
  const { handleLogWaterCup } = useHydrationHandlers({
    activeTimeZone: 'UTC',
    targetCups: 8,
    deviceSettings: DEFAULT_DEVICE_SETTINGS,
    lifeProfile: DEFAULT_LIFE_PROFILE,
    hydrationHistoryRef: historyRef,
    localWriteLockUntilRef: { current: 0 },
    lastServerFieldsRef: { current: {} },
    clientIdRef: { current: 'client-abcd' },
    persistentAlertRef: { current: null },
    handleLogWaterCupRef: { current: () => undefined },
    setHydrationHistory: vi.fn(),
    setActiveAudioAlert: vi.fn(),
    setPersistentAlert: vi.fn(),
    setAlarmRinging: vi.fn(),
    pushToTasksVaultImmediately: push,
    pushFullCloudBackupImmediately: driveBackup,
    emitCrossDeviceSync,
  });
  return { today, historyRef, push, driveBackup, emitCrossDeviceSync, handleLogWaterCup };
}

describe('?action=water shortcut', () => {
  it('adds one cup with an id, pushes it to the cloud and writes no water streak', () => {
    vi.stubGlobal('window', {
      location: { search: '?action=water', pathname: '/' },
      history: { replaceState: vi.fn() },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const { historyRef, push, driveBackup, handleLogWaterCup } = setupWater();
    const setStreaks = vi.fn();

    useAppMiscHandlers({
      shortcutHandledRef: { current: false },
      handleLogWaterCup,
      setStreaks,
      setActiveTab: vi.fn(),
      showToast: vi.fn(),
    } as unknown as UseAppMiscHandlersParams);

    const logged = historyRef.current[6];
    expect(logged.cupsLogged).toBe(1);
    expect(logged.slotOpIds?.[0]).toMatch(/^w_/);
    expect(push).toHaveBeenCalledTimes(1);
    expect(Object.keys((push.mock.calls[0] as unknown[])[0] as object).filter((k) => k.startsWith('waterTarget'))).toEqual([]);
    expect(setStreaks).not.toHaveBeenCalled();
    expect(driveBackup).not.toHaveBeenCalled(); // Drive isn't read yet at launch
  });
});

describe('water reminder Done', () => {
  it.each(['water_4_DATE_720', 'water_DATE_4'])('fills cup 4 with key %s and leaves cup 3 empty', (key) => {
    const { today, historyRef, emitCrossDeviceSync, handleLogWaterCup } = setupWater(2);
    const alertKey = key.replace('DATE', today);

    expect(handleLogWaterCup({ alertKey, waterOpId: 'cup-four' })).toBe(true);

    const logged = historyRef.current[6];
    expect(logged.cupsLogged).toBe(3);
    expect(logged.slots.slice(0, 4)).toEqual([true, true, false, true]);
    expect(logged.slotOpIds?.[3]).toBe('cup-four');
    expect(emitCrossDeviceSync).toHaveBeenCalledWith('alarm_dismiss', 'water_confirmed', undefined,
      expect.objectContaining({ occurrenceKey: alertKey, slotIndex: 3 }));
  });
});

describe('water signal carries the real slot', () => {
  it('T1: a position-less log emits the slot it landed in', () => {
    const { emitCrossDeviceSync, handleLogWaterCup } = setupWater(0);
    handleLogWaterCup();
    expect(emitCrossDeviceSync).toHaveBeenCalledWith('alarm_dismiss', 'water_confirmed', undefined,
      expect.objectContaining({ slotIndex: 0 }));
  });

  it('T2: a stale merged slotIndex cannot move the receiver off the sender cup', () => {
    const { emitCrossDeviceSync, handleLogWaterCup } = setupWater(0);
    handleLogWaterCup();
    const extra = (emitCrossDeviceSync.mock.calls[0] as unknown[])[3] as Record<string, unknown>;
    const merged = { slotIndex: 6, waterOpId: 'old', ...extra }; // simulates the old Firestore merge
    let received = emptyHydrationDay('d', 'x', 7);
    applyRemoteAlertConfirmation({
      action: 'water_confirmed', extra: merged, fallbackOpId: 'fb', alertId: 'water',
      logWaterCup: (o) => { received = addCupToDay(received, o!.waterOpId!, o!.slotIndex); },
      toggleMedication: () => {},
    });
    expect(received.slots.flatMap((s, i) => (s ? [i + 1] : []))).toEqual([1]);
  });
});

describe('water exact alarm batch', () => {
  it('omits water_<date>_<cupIndex> immediately when slots[idx] becomes true', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T11:59:00.000Z'));
    try {
      const baseInput = {
        activeTimeZone: 'UTC',
        todayCairoIso: '2026-12-11',
        lifeProfile: DEFAULT_LIFE_PROFILE,
        dailyRhythmPlan: {
          dayStartMin: 6 * 60, wakeMin: 6 * 60, bedtimeMin: 23 * 60, cupSizeMl: 250,
          isFastingToday: false, isFastingTomorrow: false,
          hydrationSlots: [
            { cupIndex: 1, timeMinutes: 12 * 60, kind: 'regular' },
            { cupIndex: 2, timeMinutes: 14 * 60, kind: 'regular' },
          ],
        },
        quietMode: 'off', adhanOverrideSilent: false, sanctuaryOverrideUntilMs: 0, lowEnergyActive: false,
        includePrayerAnchors: false, prayers: [], sunlightSettings: { enabled: false }, sunlightSessions: [],
        waterRemindersEnabled: true, targetCups: 2, travelState: { active: false },
        medications: [], liveBlocks: [], dayTasks: [], habits: [], resolvedHabits: [],
        hydrationToday: { dateKey: '2026-12-11', labelAr: 'x', cupsLogged: 0, targetCups: 2, slots: [false, false] },
      } as unknown as BuildExactAlarmsInput;

      const beforeIds = buildExactAlarmBatch(baseInput).alarms.map((a) => a.id);
      expect(beforeIds).toContain('water_2026-12-11_1');
      expect(beforeIds).toContain('water_2026-12-11_2');

      const afterIds = buildExactAlarmBatch({
        ...baseInput,
        hydrationToday: { ...baseInput.hydrationToday!, cupsLogged: 1, slots: [true, false] },
      }).alarms.map((a) => a.id);
      expect(afterIds).not.toContain('water_2026-12-11_1');
      expect(afterIds).toContain('water_2026-12-11_2');
    } finally {
      vi.useRealTimers();
    }
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAppSettingsPatch, type ApplyAppSettingsCtx } from './applyAppSettingsHelper';
import { useAppMiscHandlers, type UseAppMiscHandlersParams } from './useAppMiscHandlers';
import { useHydrationHandlers, type UseHydrationHandlersParams } from './useHydrationHandlers';
import { useScheduleAndTravelHandlers } from './useScheduleAndTravelHandlers';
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

describe('?action=water shortcut', () => {
  it('adds one cup with an id, pushes it to the cloud and writes no water streak', () => {
    vi.stubGlobal('window', {
      location: { search: '?action=water', pathname: '/' },
      history: { replaceState: vi.fn() },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const today = new Date().toISOString().slice(0, 10);
    const historyRef = {
      current: Array.from({ length: 7 }, (_, i): HydrationDayLog => ({
        dateKey: i === 6 ? today : `day-${i}`,
        labelAr: 'x',
        cupsLogged: 0,
        targetCups: 8,
        slots: Array.from({ length: 8 }, () => false),
      })),
    };
    const push = vi.fn(async () => undefined);
    const driveBackup = vi.fn(async () => true);
    const setStreaks = vi.fn();
    const { handleLogWaterCup } = useHydrationHandlers({
      activeTimeZone: 'UTC',
      targetCups: 8,
      hydrationHistoryRef: historyRef,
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
      emitCrossDeviceSync: vi.fn(),
    } as unknown as UseHydrationHandlersParams);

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

/** 23:55 -> 00:05 with the history not rolled yet. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHydrationHandlers, type UseHydrationHandlersParams } from '../../../app/useHydrationHandlers';
import { emptyHydrationDay, toggleCupInDay } from '../../hydration/hydrationDays';
import type { HydrationDayLog } from '../../../types/dayrhythm';

vi.mock('react', () => ({ useCallback: <T,>(fn: T) => fn }));
vi.mock('../../../utils/appHelpers/hydration', async (orig) => await orig<object>());
vi.mock('../../../hooks/useMedications', () => ({ MEDS_STORAGE_KEY: 'meds' }));
vi.mock('../../../firebase/typesAndDefaults', () => ({ DEFAULT_CREATIVE_ACTIVITIES: [], DEFAULT_HABITS: [], DEFAULT_MEMORIES: [] }));
vi.mock('../../../firebase/habitSanitizers', () => ({}));
vi.mock('../../../firebase/memoriesRepo', () => ({}));
vi.mock('../../../services/api/cache', () => ({ clearGeminiClientCache: () => undefined }));
vi.mock('../../../services/api/chatMessages', () => ({ sanitizePersistedChats: (x: unknown) => x }));
vi.mock('../../audioEngine', async (orig) => ({ ...(await orig<object>()), stopContinuousAlert: vi.fn() }));
vi.mock('../../../utils/deviceHelpers', () => ({ stopNativeAlerts: vi.fn() }));
vi.mock('../../../services/spircClient', () => ({ sendEntity: vi.fn() }));

const TZ = 'Africa/Cairo';

const emit = vi.fn();

function mount() {
  let yesterday = emptyHydrationDay('2026-03-02', 'x', 8);
  for (let i = 0; i < 3; i++) yesterday = toggleCupInDay(yesterday, i, `w_y${i}`);
  const historyRef = { current: [emptyHydrationDay('2026-03-01', 'x', 8), yesterday] as HydrationDayLog[] };
  const handlers = useHydrationHandlers({
    activeTimeZone: TZ, targetCups: 8, deviceSettings: {}, lifeProfile: {},
    hydrationHistoryRef: historyRef, localWriteLockUntilRef: { current: 0 }, lastServerFieldsRef: { current: {} },
    clientIdRef: { current: 'client1' }, persistentAlertRef: { current: null }, handleLogWaterCupRef: { current: () => {} },
    setHydrationHistory: () => {}, setActiveAudioAlert: () => {}, setPersistentAlert: () => {}, setAlarmRinging: () => {},
    pushToTasksVaultImmediately: async () => {}, pushFullCloudBackupImmediately: async () => true, emitCrossDeviceSync: emit,
  } as unknown as UseHydrationHandlersParams);
  const day = (iso: string) => historyRef.current.find((d) => d.dateKey === iso);
  return { handlers, day };
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-03-02T22:05:00Z') }); // 00:05 on 3 March in Cairo
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
});
afterEach(() => vi.useRealTimers());

describe('water across midnight', () => {
  it('logs the first cup on the new day', () => {
    const { handlers, day } = mount();
    handlers.handleLogWaterCup();
    expect(day('2026-03-03')?.cupsLogged).toBe(1);
    expect(day('2026-03-02')?.cupsLogged).toBe(3);
  });

  it('an alert cup for today is not swallowed by yesterday’s filled slot', () => {
    const { handlers, day } = mount();
    handlers.handleLogWaterCup({ alertKey: 'water_1_2026-03-03_5' });
    expect(day('2026-03-03')?.cupsLogged).toBe(1);
  });

  it('tapping the first cup fills today and closes like a new cup', () => {
    const { handlers, day } = mount();
    emit.mockClear();
    handlers.handleToggleWaterSlot(0);
    expect(emit).toHaveBeenCalledWith('alarm_dismiss', 'water_confirmed', undefined, expect.objectContaining({ hydrationDateKey: '2026-03-03' }));
    expect(day('2026-03-03')?.slots[0]).toBe(true);
    expect(day('2026-03-02')?.cupsLogged).toBe(3);
  });
});

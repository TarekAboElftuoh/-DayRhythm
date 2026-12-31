/** Audit P1-3: a replayed dismissal marks its own day, never today's copy of the block. */
import { beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ live: (_signal: object): void => {} }));
vi.mock('react', () => ({ useCallback: (f: unknown) => f, useEffect: (fn: () => void) => void fn() }));
vi.mock('../services/cloudState/liveSignals', () => ({
  subscribeToCloudLiveSignals: (_uid: string, onSignal: (s: object) => void) => { h.live = onSignal; return () => {}; },
}));
vi.mock('../services/cloudState/userDocAndVault', () => ({ subscribeToUserDocument: () => () => {} }));
vi.mock('./useInitialCloudSettingsLoader', () => ({ useInitialCloudSettingsLoader: () => {} }));
vi.mock('../engines/audioEngine', async (original) => ({
  ...await original<object>(), stopContinuousAlert: vi.fn(), stopSmartChargeCompleteAlert: vi.fn(),
}));
vi.mock('../utils/deviceHelpers', () => ({ stopNativeAlerts: vi.fn() }));
vi.mock('../services/hapticBridge', () => ({ cancelVibration: vi.fn() }));

import { completedKey, todayStamp } from '../utils/completedStore';
import { useFirestoreListeners, type UseFirestoreListenersParams } from './useFirestoreListeners';

let done: Record<string, boolean>;
let acknowledged: Set<string>;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-31T09:00:00Z') });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal('window', new EventTarget());
  done = {};
  acknowledged = new Set();
  const ref = <T,>(current: T) => ({ current });
  useFirestoreListeners({
    firebaseUser: { uid: 'u' }, account: ref({ uid: 'u' }), clientIdRef: ref('pc'), seenSyncOpIdsRef: ref(new Set()),
    persistentAlertRef: ref(null), acknowledgedBlockIdsRef: ref(acknowledged),
    setCompletedOverrides: (fn: (p: Record<string, boolean>) => Record<string, boolean>) => { done = fn(done); },
    setSmartChargeAudioActive: vi.fn(), setActiveAudioAlert: vi.fn(), setPersistentAlert: vi.fn(), setAlarmRinging: vi.fn(),
    showToastRef: ref(vi.fn()), handleLogWaterCupRef: ref(vi.fn()), handleToggleMedicationRef: ref(vi.fn()),
  } as unknown as UseFirestoreListenersParams);
});

let op = 0;
const dismiss = (action: string, occurrenceKey?: string) => h.live({
  status: 'dismissed', clientId: 'phone', opId: `op${op += 1}`, timestampMs: Date.now(), action,
  extra: { blockId: 'prayer_fajr', occurrenceKey },
});

it('marks only the day named by the occurrence key', () => {
  dismiss('dismiss', 'prayer_fajr_2026-12-30_300');
  expect(done).toEqual({ [completedKey('2026-12-30', 'prayer_fajr')]: true });
  expect(acknowledged.size).toBe(0);
});

it('marks today for a key dated today', () => {
  dismiss('dismiss', `prayer_fajr_${todayStamp()}_300`);
  expect(done).toEqual({ [completedKey(todayStamp(), 'prayer_fajr')]: true });
});

it('a key with no date marks nothing', () => {
  dismiss('dismiss', 'alert_abc123');
  expect(done).toEqual({});
});

it.each(['block_deleted', 'event_deleted'])('%s does not mark the block done', (action) => {
  dismiss(action);
  expect(done).toEqual({});
});

it('an unticked block with no open card is not marked done', () => {
  dismiss('block_completed');
  expect(done).toEqual({});
});

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('window', Object.assign(win, {
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id?: number) => clearTimeout(id),
  }));
  vi.stubGlobal('document', doc);
  vi.stubGlobal('localStorage', { setItem: () => {}, getItem: () => null });
  return { win, doc, fetch: vi.fn(), recovery: vi.fn() };
});
let cleanup: void | (() => void);
vi.mock('react', () => ({ useEffect: (fn: () => void | (() => void)) => { cleanup = fn(); } }));
vi.mock('../services/cloudState/hydrationAndSettings', () => ({
  fetchCloudUserSettings: h.fetch, deleteCloudCompleted: vi.fn(),
}));
vi.mock('../firebase/errorAndRecovery', () => ({ awaitNetworkRecovery: h.recovery }));
vi.mock('../services/cloudState/userDocAndVault', () => ({ deleteTasksVaultListIfPresent: vi.fn() }));
vi.mock('../services/googleCalendarAuth', () => ({ getOrRefreshCalendarAccessToken: async () => null }));
vi.mock('../services/spircClient', () => ({ persistToNativeSqlite: vi.fn(), SPIRC_ENTITY: { STATE_V3: 1 } }));
vi.mock('../services/spirc/entityBus', () => ({ setSpircHydrated: vi.fn() }));
vi.mock('../firebase/core', () => ({ getNativeCloudAuthPayload: () => null }));
vi.mock('../services/nativeBridgeTypes', () => ({ getAndroidBridge: () => null }));
vi.mock('./accountSeed', () => ({
  ACCOUNT_UID_STORAGE_KEY: 'k',
  accountSeedPatch: () => ({ patch: {}, expiredCompleted: [] }),
}));
vi.mock('./hydrationMerge', () => ({
  filterQueuedPatches: () => [], getDeviceLocationFix: () => null, overlayDeviceLocation: () => null,
}));

import { noteKnownSettings, recordSettingsEdit } from './settingsOutbox';
import { useInitialCloudSettingsLoader, type UseInitialCloudSettingsLoaderParams } from './useInitialCloudSettingsLoader';

const ref = <T,>(current: T) => ({ current });
const flush = () => vi.advanceTimersByTimeAsync(0);

function mount() {
  const session = { uid: 'u1', ready: false, applyBaseline: vi.fn(() => { session.ready = true; }) };
  const p = {
    account: ref(session), firebaseUser: { uid: 'u1', isAnonymous: false },
    setIsLoadingSettings: vi.fn(), isLoadingSettingsRef: ref(false), hasHydratedRemoteRef: ref(false),
    lastFirestoreUpdatedAtRef: ref(0), setFirestoreReady: vi.fn(), setFirestoreSynced: vi.fn(),
    applyOrDeferRef: ref(vi.fn()), pendingPatchesBeforeHydrationRef: ref([]),
    saveCloudUserSettingsImmediately: vi.fn(), localWriteLockUntilRef: ref(0),
    lifeProfileRef: ref({}), setLifeProfile: vi.fn(),
  };
  useInitialCloudSettingsLoader(p as unknown as UseInitialCloudSettingsLoaderParams);
  return { session, p };
}

beforeEach(() => { vi.useFakeTimers(); h.fetch.mockReset(); h.recovery.mockReset().mockResolvedValue(undefined); });
afterEach(() => { if (typeof cleanup === 'function') cleanup(); vi.useRealTimers(); });

it('waits for an in-flight network reset before the first cloud read', async () => {
  let finish!: () => void;
  h.recovery.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
  h.fetch.mockResolvedValue({ targetCups: 9 });
  const { session } = mount();
  await flush();
  expect(h.fetch).not.toHaveBeenCalled();
  finish();
  await flush();
  expect(h.fetch).toHaveBeenCalledTimes(1);
  expect(session.applyBaseline).toHaveBeenCalled();
});

it('resets the backoff when the app returns online instead of waiting out the delay', async () => {
  h.fetch.mockRejectedValueOnce(new Error('cache')).mockRejectedValueOnce(new Error('cache')).mockResolvedValue(null);
  mount();
  await flush();
  await vi.advanceTimersByTimeAsync(2000);
  expect(h.fetch).toHaveBeenCalledTimes(2);
  // Next scheduled retry would be 4s away; coming online must retry right now.
  h.win.dispatchEvent(new Event('online'));
  await flush();
  expect(h.fetch).toHaveBeenCalledTimes(3);
});

it('applies and re-sends settings edited before an offline restart, over an older cloud copy', async () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); },
  });
  noteKnownSettings('u1', { lifeProfile: { adhanLeadMinutes: 10 } });
  recordSettingsEdit('u1', { lifeProfile: { adhanLeadMinutes: 20 } } as never);
  h.fetch.mockResolvedValue({ lifeProfile: { adhanLeadMinutes: 10, cupSizeMl: 400 }, updatedAtMs: 1 });
  const { session, p } = mount();
  await flush();
  const lifeProfile = { adhanLeadMinutes: 20, cupSizeMl: 400 };
  expect(session.applyBaseline).toHaveBeenCalledWith(expect.objectContaining({ lifeProfile }), expect.any(Function));
  expect(p.saveCloudUserSettingsImmediately).toHaveBeenCalledWith({ lifeProfile });
});

it('resets the backoff when the app returns to the foreground', async () => {
  h.fetch.mockRejectedValueOnce(new Error('cache')).mockResolvedValue(null);
  const { session } = mount();
  await flush();
  expect(h.fetch).toHaveBeenCalledTimes(1);
  h.doc.dispatchEvent(new Event('visibilitychange'));
  await flush();
  expect(h.fetch).toHaveBeenCalledTimes(2);
  expect(session.applyBaseline).toHaveBeenCalled();
});

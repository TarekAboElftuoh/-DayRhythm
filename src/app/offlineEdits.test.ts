/** Audit 2.2: a session that starts offline keeps its memories, activities and fasting choice. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CreativeActivityItem, MemoryItem } from '../types/dayrhythm';

const h = vi.hoisted(() => ({ fetch: vi.fn(), cleanups: [] as Array<() => void> }));
vi.mock('react', () => ({
  useCallback: (f: unknown) => f, useRef: (v: unknown) => ({ current: v }),
  useEffect: (fn: () => void | (() => void)) => { const stop = fn(); if (stop) h.cleanups.push(stop); },
}));
vi.mock('../services/cloudState/hydrationAndSettings', async (original) => ({
  ...await original<object>(), fetchCloudUserSettings: h.fetch, deleteCloudCompleted: vi.fn(),
  enqueueCloudSettingsSave: async () => true,
}));
vi.mock('../firebase/errorAndRecovery', async (original) => ({ ...await original<object>(), awaitNetworkRecovery: async () => {} }));
vi.mock('../services/spircClient', () => ({
  persistToNativeSqlite: vi.fn(), SPIRC_ACTION: { UPSERT: 'u' }, SPIRC_ENTITY: { STATE_V3: 's' }, sendEntityDiff: vi.fn(),
}));
vi.mock('./useIncomingRemoteSync', () => ({ useIncomingRemoteSync: () => ({}) }));
vi.mock('./persistCloudSettingsPatch', () => ({ persistCloudSettingsPatch: vi.fn() }));
vi.mock('./applyRemoteAlertsAndSettings', () => ({ applyRemoteAlertsAndSettings: vi.fn() }));

import { AccountHydration } from './accountHydration';
import { persistCloudSettingsPatch } from './persistCloudSettingsPatch';
import { useApplyRemoteAndLanSync, type UseApplyRemoteAndLanSyncParams } from './useApplyRemoteAndLanSync';
import { useCloudSyncHandlers, type UseCloudSyncHandlersParams } from './useCloudSettingsWriter';
import { useInitialCloudSettingsLoader, type UseInitialCloudSettingsLoaderParams } from './useInitialCloudSettingsLoader';
import { sanitizeCreativeActivityItem } from '../firebase/creativeSanitizers';
import { confirmSettingsWrite, markListsApplied, noteKnownSettings, overlaySettingsOutbox, recordSettingsEdit } from './settingsOutbox';
import { rebaseOnCloud } from './settingsRebase';

const ref = <T,>(current: T) => ({ current });
const memory = (id: string, ruleText = id): MemoryItem => ({ id, category: 'general', ruleText, source: 'user' });
const activity = (id: string): CreativeActivityItem => sanitizeCreativeActivityItem({ id, name: id });
const ids = (list?: Array<{ id: string }>) => (list ?? []).map((i) => i.id).sort();
const cloud = (at: number, over: object = {}) => ({
  memories: [memory('m1'), memory('m2')], creativeActivities: [{ id: 'c1', name: 'c1' }],
  fastingOverride: 'auto', fastingOverrideDateKey: '2026-12-24', updatedAtMs: at, ...over,
});
const offline = (cached: object) => async (_uid: string, onCache: (c: object) => void) => {
  onCache(cached);
  throw new Error('Account settings require a server snapshot');
};

let store: Map<string, string>;
let win: EventTarget;
let doc: EventTarget;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  win = Object.assign(new EventTarget(), {
    localStorage, setTimeout: (f: () => void, ms?: number) => setTimeout(f, ms), clearTimeout: (t?: number) => clearTimeout(t),
  });
  doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  h.fetch.mockReset();
  vi.mocked(persistCloudSettingsPatch).mockReset();
});
afterEach(() => { h.cleanups.splice(0).forEach((stop) => stop()); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** One app launch wired like the app: loader, real applier and real writer. */
function launch() {
  const session = new AccountHydration('u1');
  const account = ref(session);
  const state = { memories: ref<MemoryItem[]>([]), activities: ref<CreativeActivityItem[]>([]), fasting: { value: 'auto', date: '' } };
  const pendingPatches = ref<object[]>([]);
  const applyCtx = {
    memoriesRef: state.memories, creativeActivitiesRef: state.activities, setMemories: vi.fn(), setCreativeActivities: vi.fn(),
    lastSyncedMemoriesSigRef: ref(''), lastSyncedCreativeSigRef: ref(''), MEMORIES_STORAGE_KEY: 'mem', CREATIVE_STORAGE_KEY: 'cre',
    medicationsRef: ref([]), habitsRef: ref([]), localWriteLockUntilRef: ref(0), lastFirestoreUpdatedAtRef: ref(0),
    completedOverridesRef: ref({}), pomodoroRef: ref({}), lastServerFieldsRef: ref({}), lastSpircFullStateRef: ref({}),
    setFastingOverride: (value?: string, date?: string) => {
      state.fasting = { value: value ?? state.fasting.value, date: date ?? state.fasting.date };
    },
  };
  const { saveCloudUserSettingsImmediately: save } = useCloudSyncHandlers({
    account, firebaseUser: { uid: 'u1', isAnonymous: false }, clientIdRef: ref('c'), spircClusterRef: ref(null),
    lastSpircFullStateRef: ref({}), pendingPatchesBeforeHydrationRef: pendingPatches,
  } as unknown as UseCloudSyncHandlersParams);
  const { applyOrDeferRef } = useApplyRemoteAndLanSync({
    account, applyCtx, clientIdRef: ref('c'), handleIncomingRemoteSyncRef: ref(vi.fn()), refreshWorkspace: async () => {},
  } as unknown as UseApplyRemoteAndLanSyncParams);
  useInitialCloudSettingsLoader({
    account, firebaseUser: { uid: 'u1', isAnonymous: false }, setIsLoadingSettings: vi.fn(), isLoadingSettingsRef: ref(true),
    hasHydratedRemoteRef: ref(false), lastFirestoreUpdatedAtRef: ref(0), setFirestoreReady: vi.fn(), setFirestoreSynced: vi.fn(),
    applyOrDeferRef, pendingPatchesBeforeHydrationRef: pendingPatches, saveCloudUserSettingsImmediately: save,
    localWriteLockUntilRef: ref(0), lifeProfileRef: ref({}), setLifeProfile: vi.fn(),
  } as unknown as UseInitialCloudSettingsLoaderParams);
  const setMemories = (next: MemoryItem[]) => { state.memories.current = next; void save({ memories: next }); };
  const setActivities = (next: CreativeActivityItem[]) => { state.activities.current = next; void save({ creativeActivities: next }); };
  return { session, state, save, setMemories, setActivities };
}

/** What the cloud document holds after every write, applied in order. */
const written = (): Record<string, unknown> =>
  Object.assign({}, ...vi.mocked(persistCloudSettingsPatch).mock.calls.map((call) => call[2]));
const flush = () => vi.advanceTimersByTimeAsync(0);

async function offlineLaunchWithEdits() {
  h.fetch.mockImplementation(offline(cloud(500_000)));
  const app = launch();
  await flush();
  expect(ids(app.state.memories.current)).toEqual(['m1', 'm2']);
  vi.setSystemTime(1_100_000);
  app.setMemories([memory('mine'), ...app.state.memories.current]);
  app.setActivities([...app.state.activities.current, activity('mine')]);
  app.state.fasting = { value: 'fasting', date: '2026-12-25' };
  void app.save({ fastingOverride: 'fasting', fastingOverrideDateKey: '2026-12-25' });
  return app;
}
const expectKept = (state: ReturnType<typeof launch>['state']) => {
  expect(ids(state.memories.current)).toContain('mine');
  expect(ids(state.activities.current)).toContain('mine');
  expect(state.fasting).toEqual({ value: 'fasting', date: '2026-12-25' });
};

it('keeps offline additions through retries and a return to the foreground', async () => {
  const { state } = await offlineLaunchWithEdits();
  await vi.advanceTimersByTimeAsync(20_000);
  doc.dispatchEvent(new Event('visibilitychange'));
  await flush();
  expect(h.fetch.mock.calls.length).toBeGreaterThan(3);
  expectKept(state);
});

it('applies the cached copy once per session', async () => {
  h.fetch.mockImplementation(offline(cloud(500_000)));
  const { state } = launch();
  await flush();
  state.memories.current = [];
  await vi.advanceTimersByTimeAsync(20_000);
  expect(state.memories.current).toEqual([]);
});

it('keeps them after a restart and uploads them without undoing another device', async () => {
  await offlineLaunchWithEdits();
  h.cleanups.splice(0).forEach((stop) => stop());
  h.fetch.mockImplementation(offline(cloud(500_000)));
  const { state, session } = launch();
  await flush();
  expectKept(state);
  h.fetch.mockResolvedValue(cloud(900_000, { memories: [memory('m1'), memory('pc')] }));
  win.dispatchEvent(new Event('online'));
  await flush();
  expect(session.ready).toBe(true);
  expectKept(state);
  // The PC removed m2 and added its own: both must stand.
  expect(ids(state.memories.current)).toEqual(['m1', 'mine', 'pc']);
  expect(written()).toMatchObject({ fastingOverride: 'fasting', fastingOverrideDateKey: '2026-12-25' });
  expect(ids(written().memories as MemoryItem[])).toEqual(['m1', 'mine', 'pc']);
});

it('does not resend the stale whole list queued in the same session', async () => {
  const { state } = await offlineLaunchWithEdits();
  h.fetch.mockResolvedValue(cloud(900_000, { memories: [memory('m1'), memory('m2'), memory('pc')] }));
  win.dispatchEvent(new Event('online'));
  await flush();
  expect(ids(state.memories.current)).toEqual(['m1', 'm2', 'mine', 'pc']);
  for (const call of vi.mocked(persistCloudSettingsPatch).mock.calls) {
    if (call[2].memories) expect(ids(call[2].memories)).toContain('pc');
  }
});

it('sends an offline edit and an offline delete, and forgets an item added then deleted', async () => {
  const app = await offlineLaunchWithEdits();
  app.setMemories([memory('m1', 'edited')]);
  h.fetch.mockResolvedValue(cloud(900_000));
  win.dispatchEvent(new Event('online'));
  await flush();
  expect(app.state.memories.current).toEqual([memory('m1', 'edited')]);
  expect(written().memories).toEqual([memory('m1', 'edited')]);
});

it('a newer cloud fasting choice still wins', async () => {
  const { state } = await offlineLaunchWithEdits();
  h.fetch.mockResolvedValue(cloud(2_000_000, { fastingOverride: 'normal', fastingOverrideDateKey: '2026-12-25' }));
  win.dispatchEvent(new Event('online'));
  await flush();
  expect(state.fasting.value).toBe('normal');
  expect(ids(state.memories.current)).toContain('mine');
});

it('joins cups logged offline with the cups another device logged, and settles once written', async () => {
  const day = (ids: string[], at: number) => ({
    hydrationDateKey: '2026-12-25', cupsLogged: ids.length, targetCups: 8, hydrationSlotOpIds: ids,
    hydrationRemovedOpIds: [], hydrationUpdatedAtMs: at,
  });
  recordSettingsEdit('u1', day(['', 'w_phone'], 600_000));
  const pc = { ...day(['w_pc'], 700_000), updatedAtMs: 700_000 };
  const { data } = overlaySettingsOutbox('u1', pc);
  expect([...data.hydrationSlotOpIds].filter(Boolean).sort()).toEqual(['w_pc', 'w_phone']);
  expect(data.cupsLogged).toBe(2);
  // A save that waited must carry both devices' cups, and leave its other fields alone.
  const sent = rebaseOnCloud('u1', { ...day(['', 'w_phone'], 600_000), sunMode: true, fieldUpdatedAtMs: { cupsLogged: 600_000, sunMode: 5 } }, pc);
  expect(sent).toMatchObject({ cupsLogged: 2, sunMode: true, fieldUpdatedAtMs: { cupsLogged: 1_000_000, sunMode: 5 } });
  confirmSettingsWrite('u1', data);
  expect(overlaySettingsOutbox('u1', pc).fields).toEqual([]);
});

it.each([true, false])('an edit made before any snapshot arrives counts (lists on disk are this account\'s: %s)', async (mine) => {
  noteKnownSettings('u1', cloud(500_000));
  if (mine) markListsApplied('u1');
  h.fetch.mockReturnValue(new Promise(() => {}));
  const slow = launch();
  await flush();
  vi.setSystemTime(1_100_000);
  // Own lists: m1 edited, m2 deleted. After an account switch: empty defaults plus one addition.
  slow.setMemories(mine ? [memory('m1', 'edited')] : [memory('new')]);
  h.cleanups.splice(0).forEach((stop) => stop());
  h.fetch.mockResolvedValue(cloud(900_000, { memories: [memory('m1'), memory('m2'), memory('pc')] }));
  const { state } = launch();
  await flush();
  const expected = mine ? ['m1', 'pc'] : ['m1', 'm2', 'new', 'pc'];
  expect(ids(state.memories.current)).toEqual(expected);
  expect(ids(written().memories as MemoryItem[])).toEqual(expected);
  if (mine) expect(state.memories.current).toContainEqual(memory('m1', 'edited'));
});

import { AccountHydration } from './accountHydration';
/** Medication/treatment account persistence & reinstall restore safety tests. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MedicationItem } from '../types/dayrhythm';
import { sanitizeRhythmPayload } from '../firebase/habitSanitizers';
import {
  loadMedicationsUpdatedAt,
  MEDS_DELETED_IDS_STORAGE_KEY,
  MEDS_STORAGE_KEY,
  MEDS_UPDATED_AT_STORAGE_KEY,
  medSyncFields,
} from '../hooks/medications/storage';
import { applyRemoteListsAndHydration, type ApplyRemoteListsCtx } from './applyRemoteLists';
import { hydrateDriveBackup, type HydrateDriveCtx } from './hydrateDriveBackup';
import { accountSeedPatch } from './accountSeed';
import { noteKnownSettings, overlaySettingsOutbox } from './settingsOutbox';
import { mergeUserSettingsPayloads } from '../services/cloudState/hydrationAndSettings';
import { useCloudSyncHandlers, type UseCloudSyncHandlersParams } from './useCloudSettingsWriter';

const drive = vi.hoisted(() => ({ backup: {} as Record<string, unknown> }));
const spircMocks = vi.hoisted(() => ({
  persistToNativeSqlite: vi.fn(),
  sendJsonState: vi.fn(),
}));
const cloudSaveMock = vi.hoisted(() => vi.fn(async () => true));

vi.mock('react', () => ({
  useCallback: (f: unknown) => f,
  useRef: (v: unknown) => ({ current: v }),
  useEffect: () => {},
}));
vi.mock('../services/googleDriveStorage', () => ({
  loadFromGoogleDriveAppData: async () => ({ status: 'ok', data: drive.backup }),
}));
vi.mock('../services/spircClient', () => ({
  persistToNativeSqlite: spircMocks.persistToNativeSqlite,
  SPIRC_ACTION: { UPSERT: 'upsert' },
  SPIRC_ENTITY: { STATE_V3: 'state_v3' },
}));
vi.mock('../services/cloudState/hydrationAndSettings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/cloudState/hydrationAndSettings')>();
  return { ...actual, enqueueCloudSettingsSave: cloudSaveMock };
});
vi.mock('./useIncomingRemoteSync', () => ({
  useIncomingRemoteSync: () => ({
    handleIncomingRemoteSync: vi.fn(),
    handleIncomingRemoteSyncRef: { current: vi.fn() },
  }),
}));

const sampleMed = (id = 'med_vitd', overrides: Partial<MedicationItem> = {}): MedicationItem => ({
  id,
  name: 'Vitamin D3',
  time24: '09:00',
  times24: ['09:00'],
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
  fastingPolicy: 'unchanged',
  doseNote: '',
  calendarEventId: '',
  takenDosesToday: ['09:00'],
  takenDateKey: '2026-12-05',
  takenDates: ['2026-12-04', '2026-12-05'],
  doseLog: { '2026-12-04': ['09:00'], '2026-12-05': ['09:00'] },
  remainingDoses: 28,
  totalDoses: 30,
  refillAlertDays: 3,
  ...overrides,
});

let medications: MedicationItem[];
const medicationsRef = { current: [] as MedicationItem[] };
const setMedications = (u: MedicationItem[] | ((prev: MedicationItem[]) => MedicationItem[])) => {
  medications = typeof u === 'function' ? u(medications) : u;
};

beforeEach(() => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
  vi.stubGlobal('window', { localStorage, setTimeout: vi.fn() });
  medications = [];
  medicationsRef.current = [];
  spircMocks.persistToNativeSqlite.mockClear();
  spircMocks.sendJsonState.mockClear();
  cloudSaveMock.mockClear();
});

const applyLists = (remote: Record<string, unknown>) =>
  applyRemoteListsAndHydration(remote as never, {
    medicationsRef,
    setMedications,
    habitsRef: { current: [] },
    setHabits: vi.fn(),
    lastSyncedHabitsSigRef: { current: '' },
    HABITS_STORAGE_KEY: 'habits',
  } as unknown as ApplyRemoteListsCtx);

describe('account-backed medication persistence and reinstall restore', () => {
  it('restores treatment items and intake logs on fresh reinstall', () => {
    const med = sampleMed();
    applyLists({ medications: [med], medicationsUpdatedAt: 5000 });

    expect(medications).toHaveLength(1);
    expect(medications[0].id).toBe('med_vitd');
    expect(medications[0].takenDates).toContain('2026-12-05');
    expect(medications[0].doseLog?.['2026-12-04']).toEqual(['09:00']);
    expect(medications[0].remainingDoses).toBe(28);
    expect(loadMedicationsUpdatedAt()).toBe(5000);
    expect(JSON.parse(localStorage.getItem(MEDS_STORAGE_KEY) || '[]')).toHaveLength(1);
  });

  it('never overwrites local medications with untimestamped or empty remote state', () => {
    const med = sampleMed();
    medications = [med];
    medicationsRef.current = [med];
    localStorage.setItem(MEDS_STORAGE_KEY, JSON.stringify([med]));
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, '8000');

    applyLists({ medications: [], medicationsUpdatedAt: 0 });
    expect(medications).toHaveLength(1);

    applyLists({ medications: [], medicationsUpdatedAt: 4000 });
    expect(medications).toHaveLength(1);
    expect(loadMedicationsUpdatedAt()).toBe(8000);
  });

  it('respects deleted medication tombstones across Drive backup restore', async () => {
    const keep = sampleMed('med_keep');
    const gone = sampleMed('med_gone');
    localStorage.setItem(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(['med_gone']));
    drive.backup = { updatedAtMs: 9000, medicationsUpdatedAt: 9000, medications: [keep, gone] };

    await hydrateDriveBackup('token', {
      LAST_FIRESTORE_UPDATED_AT_KEY: 'fs_ts',
      lastFirestoreUpdatedAtRef: { current: 0 },
      localWriteLockUntilRef: { current: 0 },
      hasHydratedGoogleDriveRef: { current: false },
      medicationsRef,
      setMedications,
      setGoogleDriveSynced: vi.fn(),
      showToast: vi.fn(),
    } as unknown as HydrateDriveCtx);

    expect(medications.map((m) => m.id)).toEqual(['med_keep']);
  });

  it('unrelated patches do not stamp medicationsUpdatedAt or push unhydrated state_v3', async () => {
    const pendingPatchesBeforeHydrationRef = { current: [] as Array<Record<string, unknown>> };
    const { saveCloudUserSettingsImmediately } = useCloudSyncHandlers({
      account: { current: new AccountHydration('u1') },
      firebaseUser: { uid: 'u1', isAnonymous: false } as never,
      clientIdRef: { current: 'c1' },
      isLoadingSettingsRef: { current: false },
      hasHydratedRemoteRef: { current: false },
      pendingPatchesBeforeHydrationRef,
      recentCloudWriteTimestampsRef: { current: [] },
      pendingBurstPatchRef: { current: null },
      pendingBurstFlushTimerRef: { current: null },
      lastSpircFullStateRef: { current: {} },
      spircClusterRef: { current: { sendJsonState: spircMocks.sendJsonState } as never },
      lastServerFieldsRef: { current: {} },
      saveCloudUserSettingsRef: { current: async () => {} },
      setFirestoreSynced: vi.fn(),
    } as unknown as UseCloudSyncHandlersParams);

    await saveCloudUserSettingsImmediately({ quietMode: 'silent_all' });
    expect(spircMocks.persistToNativeSqlite).not.toHaveBeenCalled();
    expect(spircMocks.sendJsonState).not.toHaveBeenCalled();
    expect(cloudSaveMock).not.toHaveBeenCalled();
    expect(pendingPatchesBeforeHydrationRef.current).toHaveLength(1);
    expect(medSyncFields(false)).not.toHaveProperty('medicationsUpdatedAt');
  });

  it('saves a settings edit made before hydration to the on-disk outbox', async () => {
    noteKnownSettings('u1', { lifeProfile: { adhanLeadMinutes: 10 } });
    const { saveCloudUserSettingsImmediately } = useCloudSyncHandlers({
      account: { current: new AccountHydration('u1') },
      firebaseUser: { uid: 'u1', isAnonymous: false },
      pendingPatchesBeforeHydrationRef: { current: [] },
    } as unknown as UseCloudSyncHandlersParams);

    await saveCloudUserSettingsImmediately({ lifeProfile: { adhanLeadMinutes: 20 } as never });
    expect(overlaySettingsOutbox('u1', { lifeProfile: { adhanLeadMinutes: 10 } }).fields).toEqual(['lifeProfile']);
  });

  it('preserves medications in sanitizeRhythmPayload, mergeUserSettingsPayloads, and accountSeedPatch', () => {
    const med = sampleMed();
    const sanitized = sanitizeRhythmPayload({ medications: [med], medicationsUpdatedAt: 1234 } as never);
    expect(sanitized.medications).toHaveLength(1);
    expect(sanitized.medications?.[0].doseLog?.['2026-12-04']).toEqual(['09:00']);

    const merged = mergeUserSettingsPayloads(
      { medications: [med], medicationsUpdatedAt: 5000 } as never,
      { medications: [], medicationsUpdatedAt: 0 } as never
    );
    expect(merged.medications).toHaveLength(1);

    localStorage.setItem(MEDS_STORAGE_KEY, JSON.stringify([med]));
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, '6000');
    const seed = accountSeedPatch({});
    expect(seed.patch.medications).toHaveLength(1);
    expect(accountSeedPatch({ medications: [] }).patch.medications).toBeUndefined();
  });
});

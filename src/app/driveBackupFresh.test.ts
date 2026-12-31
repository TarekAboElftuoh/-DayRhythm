// @vitest-environment happy-dom
/** Audit P2-3: the backup sent right after a change must already hold that change. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CreativeActivityItem, HydrationDayLog, MedicationItem, MemoryItem } from '../types/dayrhythm';

const h = vi.hoisted(() => ({
  save: vi.fn(async (_token: string, _backup: unknown, _canWrite?: () => boolean) => true),
  token: vi.fn(async () => 'token'),
}));
vi.mock('../services/googleDriveStorage', () => ({
  loadFromGoogleDriveAppData: async () => ({ status: 'not_found' }),
  saveToGoogleDriveAppData: h.save, cancelPendingDriveUploads: () => {},
}));
vi.mock('../services/googleCalendarAuth', () => ({ getOrRefreshCalendarAccessToken: h.token }));
vi.mock('../services/spircClient', () => ({ sendEntity: () => {}, sendEntityDiff: () => {} }));

import { useMedicationActions } from '../hooks/useMedications';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { AccountHydration } from './accountHydration';
import { useCreativeHandlers } from './useCreativeHandlers';
import { useDriveSync, type UseDriveSyncParams } from './useDriveSync';
import { useHydrationHandlers, type UseHydrationHandlersParams } from './useHydrationHandlers';
import { useMemoryAndSleepHandlers } from './useMemoryAndSleepHandlers';
import { useScheduleAndTravelHandlers } from './useScheduleAndTravelHandlers';

const TZ = 'Africa/Cairo';
const activity = { id: 'cr_1', name: 'رسم', emoji: '🎨', loggedDates: [] } as unknown as CreativeActivityItem;
const today: HydrationDayLog = { dateKey: '2026-12-31', labelAr: 'اليوم', cupsLogged: 0, targetCups: 8, slots: Array(8).fill(false) };

const session = new AccountHydration('u1');
session.applyBaseline({}, () => {});
const account = { current: session };
const idle = async () => {};

function useHarness() {
  const [medications, setMedications] = useState<MedicationItem[]>([]);
  const [creativeActivities, setCreativeActivities] = useState<CreativeActivityItem[]>([activity]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [hydrationHistory, setHydrationHistory] = useState<HydrationDayLog[]>([today]);
  const hydrationHistoryRef = useRef(hydrationHistory);
  const drive = useDriveSync({
    account, hasHydratedGoogleDriveRef: useRef(false), setGoogleDriveSynced: () => {}, setIsSyncingGoogleDrive: () => {},
    showToast: () => {}, medications, hydrationHistory, creativeActivities, habits: [], memories, chatMessages: [],
    lifeProfile: DEFAULT_LIFE_PROFILE, capsulePrefs: { soundKey: 'default' },
  } as unknown as UseDriveSyncParams);
  const push = drive.pushFullCloudBackupImmediately;
  const shared = {
    activeTimeZone: TZ, pushToTasksVaultImmediately: idle, pushFullCloudBackupImmediately: push, showToast: () => {},
  };
  const meds = useMedicationActions({
    ...shared, medications, setMedications, getEffectiveUid: () => 'u1', clientIdRef: useRef('c'),
    onMedicationConfirmedAlertCleanup: () => {}, triggerHapticWaveform: () => {},
  });
  const creative = useCreativeHandlers({ ...shared, setCreativeActivities } as unknown as Parameters<typeof useCreativeHandlers>[0]);
  const memory = useMemoryAndSleepHandlers({ ...shared, setMemories, lifeProfile: DEFAULT_LIFE_PROFILE, dailyRhythmPlan: {} } as unknown as Parameters<typeof useMemoryAndSleepHandlers>[0]);
  const schedule = useScheduleAndTravelHandlers({ ...shared, setCreativeActivities, travelState: { active: false }, lifeProfile: DEFAULT_LIFE_PROFILE } as unknown as Parameters<typeof useScheduleAndTravelHandlers>[0]);
  const water = useHydrationHandlers({
    ...shared, targetCups: 8, deviceSettings: {}, lifeProfile: DEFAULT_LIFE_PROFILE, hydrationHistoryRef,
    setHydrationHistory, lastServerFieldsRef: useRef({}), clientIdRef: useRef('c'),
    setActiveAudioAlert: () => {}, setPersistentAlert: () => {}, setAlarmRinging: () => {},
    persistentAlertRef: useRef(null), handleLogWaterCupRef: useRef(() => {}), emitCrossDeviceSync: () => {},
  } as unknown as UseHydrationHandlersParams);
  return { drive, meds, creative, memory, schedule, water };
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: new Date('2026-12-31T08:00:00Z') });
  h.save.mockClear();
  h.token.mockReset().mockResolvedValue('token');
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

async function mount() {
  const view = renderHook(useHarness);
  await act(async () => { await view.result.current.drive.hydrateGoogleDriveOnce(); });
  return view.result;
}
type App = ReturnType<typeof useHarness>;
type Backup = Record<'medications' | 'creativeActivities' | 'memories', Array<Record<string, unknown>>>
  & { hydrationHistory: HydrationDayLog[]; medicationsUpdatedAt: number };

async function uploadedAfter(change: (app: App) => unknown): Promise<Backup> {
  const result = await mount();
  await act(async () => {
    change(result.current);
    await vi.advanceTimersByTimeAsync(0);
    await vi.dynamicImportSettled();
  });
  expect(h.save).toHaveBeenCalled();
  return h.save.mock.calls.at(-1)?.[1] as Backup;
}

it('uploads a new medication', async () => {
  const backup = await uploadedAfter((app) => app.meds.handleAddMedication({ name: 'Vitamin D', time24: '09:00' }));
  expect(backup.medications.map((m) => m.name)).toEqual(['Vitamin D']);
});

it('uploads a logged cup', async () => {
  const backup = await uploadedAfter((app) => app.water.handleLogWaterCup());
  expect(backup.hydrationHistory.at(-1)?.cupsLogged).toBe(1);
});

it('uploads a new creative activity', async () => {
  const backup = await uploadedAfter((app) =>
    app.creative.handleAddCreativeActivity({ name: 'خط', weeklyGoalSessions: 2, sessionMinutes: 30 }));
  expect(backup.creativeActivities).toHaveLength(2);
});

it('uploads a creative session ticked from the schedule', async () => {
  const backup = await uploadedAfter((app) => app.schedule.handleToggleCreativeToday('cr_1'));
  expect(backup.creativeActivities[0].loggedDates).toEqual(['2026-12-31']);
});

it('uploads a new memory rule', async () => {
  const backup = await uploadedAfter((app) => app.memory.handleAddMemory({ category: 'general', ruleText: 'قاعدة' }));
  expect(backup.memories.map((m) => m.ruleText)).toEqual(['قاعدة']);
});

it('keeps a medication list paired with its own stamp while the token is still loading', async () => {
  const result = await mount();
  let release: (token: string) => void = () => {};
  h.token.mockImplementationOnce(() => new Promise<string>((resolve) => { release = resolve; }));
  await act(async () => { result.current.meds.handleAddMedication({ name: 'A', time24: '09:00' }); });
  const firstStamp = Date.now();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5_000);
    result.current.meds.handleAddMedication({ name: 'B', time24: '10:00' });
  });
  await act(async () => {
    await vi.dynamicImportSettled();
    release('token');
    await vi.advanceTimersByTimeAsync(0);
    await vi.dynamicImportSettled();
  });
  const first = h.save.mock.calls.map((c) => c[1] as Backup).find((b) => b.medications.length === 1);
  expect(first?.medicationsUpdatedAt).toBe(firstStamp);
});

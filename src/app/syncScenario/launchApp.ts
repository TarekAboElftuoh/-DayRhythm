/** Mounts the app's real state, sync and backup hooks together in a real React tree, for the scenario tests. */
import { useRef } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { vi } from 'vitest';
import { TRAVEL_STATE_STORAGE_KEY } from '../coreStorage';
import { useAppBaseState } from '../useAppBaseState';
import { useAppSyncCloud } from '../useAppSyncCloud';
import { useAppSyncWorkspace } from '../useAppSyncWorkspace';
import { useMedicationActions } from '../../hooks/useMedications';
import { useHabitHandlers } from '../useHabitHandlers';
import { useCreativeHandlers } from '../useCreativeHandlers';
import { useMemoryAndSleepHandlers } from '../useMemoryAndSleepHandlers';
import { useScheduleAndTravelHandlers } from '../useScheduleAndTravelHandlers';
import { useUpdatesAndSignOut } from '../useUpdatesAndSignOut';
import { useBackupActions } from '../../hooks/useBackupActions';
import { account } from './fakeAccount';
import { cloud } from './fakeFirestore';

/** Same order and wiring as useAppController, without the screens, alarms and capsule layers. */
function useSyncedApp() {
  const base = useAppBaseState();
  const workspace = useAppSyncWorkspace(base);
  const sync = useAppSyncCloud(base, workspace);
  const wired = { ...base, ...workspace, ...sync };
  const { handleAddCreativeActivity } = useCreativeHandlers({
    ...wired, handleExecuteCalendarActions: async () => ({ googleSynced: false, results: [] }),
  });
  const { handleAddMemory, handleDeleteMemory } = useMemoryAndSleepHandlers({ ...wired, handleSelectTab: () => {} });
  const { handleImportBackupJson } = useBackupActions(wired);
  const { handleAddMedication } = useMedicationActions({
    ...wired, getEffectiveUid: () => wired.firebaseUser?.uid ?? '', clientIdRef: useRef('scenario'),
    onMedicationConfirmedAlertCleanup: () => {}, triggerHapticWaveform: () => {},
  });
  const habitsRef = useRef(wired.habits);
  habitsRef.current = wired.habits;
  const { handleAddHabit } = useHabitHandlers({ ...wired, habitsRef });
  const { handleToggleComplete } = useScheduleAndTravelHandlers({
    ...wired, liveBlocks: [], TRAVEL_STATE_STORAGE_KEY, rebuildOfflineSchedule: () => {},
  });
  const gpsFirstAttemptedRef = useRef(false);
  const { handleGoogleSignOut } = useUpdatesAndSignOut({ ...wired, gpsFirstAttemptedRef });
  return { ...wired, handleAddCreativeActivity, handleAddMemory, handleDeleteMemory,
    handleToggleComplete, handleImportBackupJson, handleGoogleSignOut, handleAddMedication, handleAddHabit };
}

/** Never opens: live sync stays out of these scenarios, so Firestore has to carry the data. */
class DeadSocket extends EventTarget {
  static readonly OPEN = 1;
  readyState = 0;
  binaryType = 'arraybuffer';
  send(): void {}
  close(): void { this.readyState = 3; }
}

export const START = Date.parse('2026-12-25T09:00:00Z');

export function startScenario(): void {
  vi.useFakeTimers({ now: START });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('BroadcastChannel', undefined); // Node's one would reach other test files
  vi.stubGlobal('WebSocket', DeadSocket);
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('no network in scenarios'); }));
  for (const level of ['info', 'warn', 'debug'] as const) vi.spyOn(console, level).mockImplementation(() => {});
  localStorage.clear();
  cloud.reset();
  account.reset();
  setNetwork(true);
}

export function endScenario(): void {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}

function setNetwork(up: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: up });
  cloud.setOnline(up);
}

/** Runs timers, promises and lazy imports inside React's act, so every effect has settled. */
export async function advance(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
  });
}

export async function goOffline(): Promise<void> {
  setNetwork(false);
  await act(async () => { window.dispatchEvent(new Event('offline')); });
}
export async function goOnline(): Promise<void> {
  await act(async () => { setNetwork(true); window.dispatchEvent(new Event('online')); });
  await advance(1000);
}
export async function returnToForeground(): Promise<void> {
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await advance(300);
}
export async function signIn(uid: string | null): Promise<void> {
  await act(async () => { account.signIn(uid); });
  await advance();
}

export function launchApp() {
  const { result, unmount } = renderHook(() => useSyncedApp());
  return {
    get now() { return result.current; },
    do: async (action: (app: ReturnType<typeof useSyncedApp>) => unknown) => {
      await act(async () => { await action(result.current); });
      await advance();
    },
    close: unmount,
  };
}

export const profilePath = (uid: string): string => `users/${uid}/settings/profile`;
export const rules = (list: unknown): string[] => (list as Array<{ ruleText: string }> ?? []).map((m) => m.ruleText).sort();
export const names = (list: unknown): string[] => (list as Array<{ name: string }> ?? []).map((a) => a.name).sort();
export const memory = (id: string, ruleText: string) => ({ id, category: 'general', ruleText, source: 'user' });

import {
  collection,
  deleteDoc,
  deleteField,
  FieldPath,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from '../../firebase/core';
import {
  CreativeActivityItem,
  DualStreaks,
  DynamicHabit,
  HydrationDayLog,
  MedicationItem,
  MemoryItem,
  PeriodicRitualStatus,
  PomodoroState,
  QuietModeType,
  SurfaceTheme,
  TaskSoundCategory,
  TravelState,
  WorkspaceSyncSignal,
} from '../../types/dayrhythm';

import { createPersistQueue, type PersistQueue } from './persistQueue';
import { publishSaveStatus, selectSaveStatusOwner } from './saveStatus';
import type { UserSettingsPayload } from './types';
import { mergeHydrationTodaySlots } from '../../engines/hydration/hydrationSlotMerge';
import { mergeUserSettingsPayloads } from './mergeUserSettingsPayloads';
import { omitUndefined, saveCloudUserSettings } from './saveCloudUserSettings';
import { noteSnapshots } from './syncDiagnostics';

export { mergeHydrationTodaySlots, mergeUserSettingsPayloads };

/**
 * Requirement 1: Fetch user settings from Firestore cloud (users/{uid}/settings/profile & users/{uid}).
 * Guarantees that cloud settings take strict priority over local defaults.
 * `null` means both documents genuinely do not exist; a failed read throws, so it is never
 * mistaken for an empty account.
 */
export async function fetchCloudUserSettings(
  uid: string,
  onCache?: (cached: UserSettingsPayload) => void,
): Promise<UserSettingsPayload | null> {
  if (!uid) return null;
  const [profileSnap, userDocSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid, 'settings', 'profile')),
    getDoc(doc(db, 'users', uid)),
  ]);

  const profileData = profileSnap.exists() ? (profileSnap.data() as UserSettingsPayload) : null;
  const userData = userDocSnap.exists() ? (userDocSnap.data() as UserSettingsPayload) : null;

  noteSnapshots({
    profile: { fromCache: Boolean(profileSnap.metadata?.fromCache), hasPendingWrites: Boolean(profileSnap.metadata?.hasPendingWrites) },
    user: { fromCache: Boolean(userDocSnap.metadata?.fromCache), hasPendingWrites: Boolean(userDocSnap.metadata?.hasPendingWrites) },
  });
  // Unconfirmed local writes (e.g. a night alarm dismissal) do not make the read stale; only cache does.
  if ([profileSnap, userDocSnap].some((snap) => snap.metadata?.fromCache)) {
    if (profileData || userData) onCache?.(mergeUserSettingsPayloads(userData, profileData));
    throw new Error('Account settings require a server snapshot');
  }

  if (!profileData && !userData) {
    console.info('[CloudSync] No existing cloud settings found for user:', uid);
    return null;
  }

  // Merge document data with subcollection profile data taking precedence
  return mergeUserSettingsPayloads(userData, profileData);
}

/** Removes pruned completed items; a merge write alone would keep them forever. */
export async function deleteCloudCompleted(uid: string, ids: string[]): Promise<void> {
  const [first, ...rest] = ids.slice(0, 200).flatMap((id) => [
    new FieldPath('completedOverrides', id),
    new FieldPath('completedOverrideDates', id),
  ]);
  if (!first) return;
  try {
    const ref = doc(db, 'users', uid, 'settings', 'profile');
    await updateDoc(ref, first, deleteField(), ...rest.flatMap((path) => [path, deleteField()]));
  } catch {
    // offline or no document yet: the next launch retries
  }
}

type SettingsSavedListener = (written: Partial<UserSettingsPayload>) => void;
const savedListeners = new Map<string, SettingsSavedListener>();

const settingsQueues = new Map<string, PersistQueue<Partial<UserSettingsPayload>>>();

function getSettingsQueue(uid: string): PersistQueue<Partial<UserSettingsPayload>> {
  let q = settingsQueues.get(uid);
  if (!q) {
    q = createPersistQueue<Partial<UserSettingsPayload>>({
      write: (merged) => saveCloudUserSettings(uid, merged),
      merge: (base, incoming) => mergeUserSettingsPayloads(base, incoming),
      onStatus: (status) => publishSaveStatus(uid, status),
      onSaved: (written) => savedListeners.get(uid)?.(written),
    });
    settingsQueues.set(uid, q);
  }
  return q;
}

/**
 * Background persistence: coalesced, flushed ~500ms after the last change. `immediate` flushes right away.
 * `onSaved` runs for every batch of this account that reaches the cloud, even long after this call gave up.
 */
export function enqueueCloudSettingsSave(
  uid: string,
  patch: Partial<UserSettingsPayload>,
  immediate = false,
  onSaved?: SettingsSavedListener
): Promise<boolean> {
  if (onSaved) savedListeners.set(uid, onSaved);
  const q = getSettingsQueue(uid);
  selectSaveStatusOwner(uid, q.status());
  const saved = q.enqueue(omitUndefined(patch));
  if (immediate) void q.flush();
  return saved;
}

/** Flush every pending settings batch (tab hidden / pagehide / sign-out). False when something is still unsaved. */
export async function flushAllCloudSettingsSaves(): Promise<boolean> {
  return (await Promise.all([...settingsQueues.values()].map((q) => q.flush()))).every(Boolean);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushAllCloudSettingsSaves());
  window.addEventListener('online', () => void flushAllCloudSettingsSaves());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushAllCloudSettingsSaves();
  });
}

/**
 * Requirement 3: Register a newly firing alarm in the active_alarms collection with status "ringing".
 */

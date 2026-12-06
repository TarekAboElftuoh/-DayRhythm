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
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from '../../firebase/core';
import type { AppSyncSettings, OnePlusDeviceSettings } from '../../firebase/typesAndDefaults';
import {
  CreativeActivityItem,
  DualStreaks,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PeriodicRitualStatus,
  PomodoroState,
  QuietModeType,
  SurfaceTheme,
  TaskSoundCategory,
  TravelState,
  UiPrefs,
  WorkspaceSyncSignal,
} from '../../types/dayrhythm';

import { createPersistQueue, type PersistQueue } from './persistQueue';
import type { UserSettingsPayload } from './types';
import { mergeHydrationTodaySlots } from '../../engines/hydration/hydrationDays';
import { toCloudPayload } from '../../utils/localOnlyPrefs';
import { noteSnapshots } from './syncDiagnostics';

export { mergeHydrationTodaySlots };

/**
 * Pure deep merge for UserSettingsPayload to prevent nested maps (appSettings, deviceSettings, uiPrefs, lifeProfile)
 * from overwriting sibling properties during concurrent or partial updates.
 */
export function mergeUserSettingsPayloads(
  base?: UserSettingsPayload | null,
  incoming?: UserSettingsPayload | null
): UserSettingsPayload {
  if (!base) return omitUndefined(incoming ?? {});
  if (!incoming) return omitUndefined(base);

  const mergedAppSettings = incoming.appSettings
    ? ({ ...(base.appSettings || {}), ...incoming.appSettings } as AppSyncSettings)
    : base.appSettings;

  const mergedDeviceSettings = incoming.deviceSettings
    ? ({ ...(base.deviceSettings || {}), ...incoming.deviceSettings } as OnePlusDeviceSettings)
    : base.deviceSettings;

  const mergedUiPrefs = incoming.uiPrefs
    ? ({ ...(base.uiPrefs || {}), ...incoming.uiPrefs } as UiPrefs)
    : base.uiPrefs;

  // The first load sends only the answers the account lacks; they must not replace queued ones.
  const specialFast = incoming.specialFastDecisions
    ? { specialFastDecisions: { ...base.specialFastDecisions, ...incoming.specialFastDecisions } }
    : {};

  const mergedLifeProfile = incoming.lifeProfile
    ? ({ ...(base.lifeProfile || {}), ...incoming.lifeProfile } as LifeProfile)
    : base.lifeProfile;

  let hydrationPatch: Partial<UserSettingsPayload> = {};
  if (
    typeof base.cupsLogged === 'number' &&
    typeof incoming.cupsLogged === 'number' &&
    (!base.hydrationDateKey || !incoming.hydrationDateKey || base.hydrationDateKey === incoming.hydrationDateKey)
  ) {
    // Both sides are this device's own patches, so the newer target wins.
    const target = incoming.targetCups || base.targetCups || 13;
    const mergedH = mergeHydrationTodaySlots(
      {
        dateKey: base.hydrationDateKey || incoming.hydrationDateKey || '',
        targetCups: target,
        cupsLogged: base.cupsLogged,
        slotOpIds: base.hydrationSlotOpIds,
        removedOpIds: base.hydrationRemovedOpIds,
        updatedAtMs: base.hydrationUpdatedAtMs ?? base.updatedAtMs ?? 0,
      },
      {
        dateKey: incoming.hydrationDateKey || base.hydrationDateKey || '',
        targetCups: target,
        cupsLogged: incoming.cupsLogged,
        slotOpIds: incoming.hydrationSlotOpIds,
        removedOpIds: incoming.hydrationRemovedOpIds,
        updatedAtMs: incoming.hydrationUpdatedAtMs ?? incoming.updatedAtMs ?? 0,
      }
    );
    hydrationPatch = {
      hydrationDateKey: mergedH.dateKey || incoming.hydrationDateKey,
      cupsLogged: mergedH.cupsLogged,
      targetCups: mergedH.targetCups,
      hydrationSlotOpIds: mergedH.slotOpIds,
      hydrationRemovedOpIds: mergedH.removedOpIds,
      hydrationUpdatedAtMs: mergedH.updatedAtMs,
    };
  }

  // Preserve newer/non-empty medications when merging userDoc + profileDoc.
  let medsPatch: Partial<UserSettingsPayload> = {};
  if (Array.isArray(base.medications) && Array.isArray(incoming.medications)) {
    const baseMeta = base as UserSettingsPayload & { medicationsUpdatedAt?: number };
    const incMeta = incoming as UserSettingsPayload & { medicationsUpdatedAt?: number };
    const baseTs = typeof baseMeta.medicationsUpdatedAt === 'number' ? baseMeta.medicationsUpdatedAt : 0;
    const incTs = typeof incMeta.medicationsUpdatedAt === 'number' ? incMeta.medicationsUpdatedAt : 0;
    if ((incTs === 0 && baseTs > 0) || (incTs > 0 && baseTs > incTs) || (incoming.medications.length === 0 && incTs === 0 && base.medications.length > 0)) {
      medsPatch = {
        medications: base.medications,
        ...(baseTs > 0 ? { medicationsUpdatedAt: baseTs } : {}),
      } as Partial<UserSettingsPayload>;
    }
  }

  const result = {
    ...base,
    ...incoming,
    ...medsPatch,
    ...hydrationPatch,
    ...specialFast,
    appSettings: mergedAppSettings,
    deviceSettings: mergedDeviceSettings,
    uiPrefs: mergedUiPrefs,
    lifeProfile: mergedLifeProfile,
    ...(base.fieldUpdatedAtMs || incoming.fieldUpdatedAtMs
      ? { fieldUpdatedAtMs: { ...base.fieldUpdatedAtMs, ...incoming.fieldUpdatedAtMs } }
      : {}),
  };
  return omitUndefined(result);
}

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

/**
 * Save user settings to Firestore with merge: true.
 * ONE document only (users/{uid}/settings/profile): it wins over the legacy users/{uid} copy on read,
 * so the old dual profile+user write is gone.
 */
function omitUndefined<T extends object>(input: T): T {
  const output = { ...input };
  for (const key of Object.keys(output)) {
    if (Object.getOwnPropertyDescriptor(output, key)?.value === undefined) Reflect.deleteProperty(output, key);
  }
  return output;
}

async function saveCloudUserSettings(
  uid: string,
  patch: Partial<UserSettingsPayload>
): Promise<boolean> {
  if (!uid) return false;
  try {
    const payload = {
      ...toCloudPayload(omitUndefined(patch)),
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'settings', 'profile'), payload, { merge: true });
    return true;
  } catch (error) {
    console.error('[CloudSync] Failed saving user settings to cloud:', error);
    return false;
  }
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

const settingsQueues = new Map<string, PersistQueue<Partial<UserSettingsPayload>>>();

function getSettingsQueue(uid: string): PersistQueue<Partial<UserSettingsPayload>> {
  let q = settingsQueues.get(uid);
  if (!q) {
    q = createPersistQueue<Partial<UserSettingsPayload>>({
      write: (merged) => saveCloudUserSettings(uid, merged),
      merge: (base, incoming) => mergeUserSettingsPayloads(base, incoming),
    });
    settingsQueues.set(uid, q);
  }
  return q;
}

/** Background persistence: coalesced, flushed ~500ms after the last change. `immediate` flushes right away. */
export function enqueueCloudSettingsSave(
  uid: string,
  patch: Partial<UserSettingsPayload>,
  immediate = false
): Promise<boolean> {
  const q = getSettingsQueue(uid);
  const saved = q.enqueue(omitUndefined(patch));
  if (immediate) void q.flush();
  return saved;
}

/** Flush every pending settings batch (tab hidden / pagehide / uid change). */
function flushAllCloudSettingsSaves(): Promise<unknown> {
  return Promise.all([...settingsQueues.values()].map((q) => q.flush()));
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushAllCloudSettingsSaves());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushAllCloudSettingsSaves();
  });
}

/**
 * Requirement 3: Register a newly firing alarm in the active_alarms collection with status "ringing".
 */

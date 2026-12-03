import { auth } from './core';
import { VALID_QUIET_MODES, type OnePlusDeviceSettings } from './typesAndDefaults';
import { sanitizePhoneBattery, sanitizeSyncSignal } from './fieldSanitizers';
import { sanitizeRhythmPayload } from './habitSanitizers';
import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  indexedDBLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  disableNetwork,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CreativeActivityItem,
  CreativeCadence,
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitStatus,
  LifeProfile,
  MedicationFastingPolicy,
  MedicationItem,
  MemoryCategory,
  MemoryItem,
  PersistedChatMessage,
  PeriodicRitualStatus,
  PhoneBatteryTelemetry,
  PomodoroState,
  QuietModeType,
  SleepStrategy,
  SoundRepeatMap,
  SoundRepeatSetting,
  SurfaceTheme,
  TaskSoundCategory,
  TravelState,
  UiPrefs,
  WorkspaceSyncSignal,
} from '../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE, DEFAULT_MEMORIES } from '../engines/lifeRhythmEngine';
import { DEFAULT_SOUND_REPEATS } from '../engines/audioEngine';

import { db } from './core';
import { getCloudQuotaPausedUntil, handleFirestoreError, OperationType } from './errorAndRecovery';
import { createResilientSnapshot, withFirestoreWriteRetry } from './snapshotAndRetry';
import { DEFAULT_DEVICE_SETTINGS, DEFAULT_MEDICATIONS, DEFAULT_CREATIVE_ACTIVITIES, DEFAULT_HABITS, sanitizeAppSyncSettings, type SyncedRhythmPayload } from './typesAndDefaults';
import { sanitizeDeviceSettings, sanitizeLifeProfile } from './profileSanitizers';
import { sanitizeCreativeActivityItem, sanitizeDynamicHabit, sanitizeUiPrefs } from './habitSanitizers';
import { sanitizeMedicationItem } from './medSanitizers';

export function isFirestoreTimestamp(val: unknown): val is Timestamp {
  return (
    val instanceof Timestamp ||
    (typeof val === 'object' &&
      val !== null &&
      (typeof (val as { toMillis?: unknown }).toMillis === 'function' ||
        (typeof (val as { seconds?: unknown }).seconds === 'number' &&
          typeof (val as { nanoseconds?: unknown }).nanoseconds === 'number')))
  );
}

export const knownCreatedAtByUid = new Map<string, Timestamp>();

export async function publishWorkspaceSyncSignal(
  uid: string,
  signal: WorkspaceSyncSignal
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const cleanSignal = sanitizeSyncSignal(signal);
  if (!cleanSignal) return;
  try {
    const docRef = doc(db, 'users', uid);
    await setDoc(
      docRef,
      {
        syncSignal: cleanSignal,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Non-blocking: WebSocket + polling still reconcile
  }
}

export async function publishPhoneBatteryTelemetry(
  uid: string,
  telemetry: PhoneBatteryTelemetry
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const clean = sanitizePhoneBattery(telemetry);
  if (!clean) return;
  try {
    const docRef = doc(db, 'users', uid);
    await updateDoc(docRef, {
      phoneBattery: clean,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking: WebSocket still delivers instant live updates
  }
}

export async function saveUserUiPrefs(
  uid: string,
  uiPrefs: UiPrefs
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const clean = sanitizeUiPrefs(uiPrefs);
  if (!clean) return;
  try {
    const docRef = doc(db, 'users', uid);
    await updateDoc(docRef, {
      uiPrefs: clean,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking: full state save will also sync uiPrefs
  }
}

export const ALLOWED_USER_DOC_KEYS = new Set([
  'uid',
  'hydrationDateKey',
  'cupsLogged',
  'targetCups',
  'hydrationWeeklyCounts',
  'hydrationSlotOpIds',
  'hydrationRemovedOpIds',
  'hydrationUpdatedAtMs',
  'dailyCommitmentDays',
  'dailyCommitmentDoneToday',
  'waterTargetDays',
  'waterTargetDoneToday',
  'quietMode',
  'adhanOverrideSilent',
  'surfaceTheme',
  'deviceSettings',
  'lifeProfile',
  'syncSignal',
  'phoneBattery',
  'uiPrefs',
  'appSettings',
  'medicationsUpdatedAt',
  'deletedMedicationIds',
  'habits',
  'createdAt',
  'updatedAt',
]);

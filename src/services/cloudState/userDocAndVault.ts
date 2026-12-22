import type { UserSettingsPayload } from './types';
import { mergeUserSettingsPayloads } from './hydrationAndSettings';
import {
  collection,
  deleteDoc,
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
import { isMongoProvider, mongoWatchUser } from '../../firebase/mongoBridge';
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


export function subscribeToUserDocument(
  uid: string,
  onUpdate: (data: UserSettingsPayload) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!uid) return () => {};
  if (isMongoProvider()) {
    return mongoWatchUser(uid, (user, profile) => onUpdate(mergeUserSettingsPayloads(user, profile)), onError);
  }

  const userDocRef = doc(db, 'users', uid);
  const profileRef = doc(db, 'users', uid, 'settings', 'profile');

  let cachedUserDoc: UserSettingsPayload = {};
  let cachedProfile: UserSettingsPayload = {};
  let userConfirmed = false;
  let profileConfirmed = false;
  let notifyScheduled = false;
  // Set on unsubscribe: a notify queued before teardown must not fire into a later user's session.
  let disposed = false;

  const handleMergeAndNotify = () => {
    if (notifyScheduled || !userConfirmed || !profileConfirmed) return;
    notifyScheduled = true;
    queueMicrotask(() => {
      notifyScheduled = false;
      if (disposed) return;
      const origin =
        (cachedProfile.updatedAtMs || 0) >= (cachedUserDoc.updatedAtMs || 0)
          ? (cachedProfile.originClientId || cachedUserDoc.originClientId)
          : (cachedUserDoc.originClientId || cachedProfile.originClientId);
      const merged = mergeUserSettingsPayloads(cachedUserDoc, cachedProfile);
      onUpdate({
        ...merged,
        originClientId: origin,
      });
    });
  };

  const unsubUser = onSnapshot(
    userDocRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      userConfirmed = true;
      cachedUserDoc = snapshot.exists() ? snapshot.data() : {};
      handleMergeAndNotify();
    },
    (err) => {
      console.warn('[CloudSync] UserDoc onSnapshot error:', err);
      onError?.(err);
    }
  );

  const unsubProfile = onSnapshot(
    profileRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      profileConfirmed = true;
      cachedProfile = snapshot.exists() ? snapshot.data() : {};
      handleMergeAndNotify();
    },
    (err) => {
      console.warn('[CloudSync] ProfileDoc onSnapshot error:', err);
      onError?.(err);
    }
  );

  return () => {
    disposed = true;
    unsubUser();
    unsubProfile();
  };
}

import type { AccountHydrationRef } from './accountHydration';
import type React from 'react';
import type {
  CreativeActivityItem,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PersistedChatMessage,
  QuietModeType,
  TravelState,
} from '../types/dayrhythm';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import { normalizeCapsuleSoundKey } from '../components/pip/types';
import { sanitizeCreativeActivityItem, sanitizeDynamicHabit } from '../firebase/habitSanitizers';
import { sanitizeDeviceSettings } from '../firebase/profileSanitizers';
import { sanitizeMedicationItem } from '../firebase/medSanitizers';
import { sanitizeMemoryItem } from '../firebase/memoriesRepo';
import type { OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import { loadFromGoogleDriveAppData, type FullDayRhythmCloudBackup } from '../services/googleDriveStorage';
import { migrateAppState } from '../utils/schemaMigration';
import { SCHEMA_VERSION } from '../utils/schemaMigration';
import { SELECTED_LOGO_STORAGE_KEY } from '../components/logoRegistry';
import { CAPSULE_PREFS_STORAGE_KEY, CHAT_STORAGE_KEY, CREATIVE_STORAGE_KEY, HABITS_STORAGE_KEY, MEMORIES_STORAGE_KEY, STORAGE_KEY } from '../utils/appHelpers/storage';
import {
  loadDeletedMedicationIds,
  loadMedicationsUpdatedAt,
  MEDS_DELETED_IDS_STORAGE_KEY,
  MEDS_STORAGE_KEY,
  MEDS_UPDATED_AT_STORAGE_KEY,
} from '../hooks/medications/storage';
import { filterDeletedHabits, isStaleHabitList, mergeDeletedHabitIds, storeHabitsUpdatedAt } from '../utils/deletedHabits';
import { mergeHydrationHistory } from '../engines/hydration/hydrationRemoteDays';
import { sanitizeLifeProfile, sanitizeTravelState } from './sanitizers';
import { pickIncomingQuiet, readQuietSyncFields, readStoredQuiet, writeStoredQuiet } from './quietModeState';
import { isLocalOnlyMigrated } from '../utils/localOnlyPrefs';
import { mergeDayTasksFromBackup } from '../components/dashboard/dayTaskBus';

export interface HydrateDriveCtx {
  account?: AccountHydrationRef;
  LAST_FIRESTORE_UPDATED_AT_KEY: string;
  TRAVEL_STATE_STORAGE_KEY: string;
  hasHydratedGoogleDriveRef: React.MutableRefObject<boolean>;
  lastFirestoreUpdatedAtRef: React.MutableRefObject<number>;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  lifeProfileRef: React.MutableRefObject<LifeProfile>;
  medicationsRef: React.MutableRefObject<MedicationItem[]>;
  quietModeRef: React.MutableRefObject<QuietModeType>;
  sanctuaryOverrideUntilMsRef: React.MutableRefObject<number>;
  lastScheduledAlarmsJsonRef: React.MutableRefObject<string>;
  travelStateRef: React.MutableRefObject<TravelState>;
  setGoogleDriveSynced: React.Dispatch<React.SetStateAction<boolean>>;
  setLifeProfile: React.Dispatch<React.SetStateAction<LifeProfile>>;
  setMedications: React.Dispatch<React.SetStateAction<MedicationItem[]>>;
  setHydrationHistory: React.Dispatch<React.SetStateAction<HydrationDayLog[]>>;
  setCreativeActivities: React.Dispatch<React.SetStateAction<CreativeActivityItem[]>>;
  setHabits: React.Dispatch<React.SetStateAction<DynamicHabit[]>>;
  setMemories: React.Dispatch<React.SetStateAction<MemoryItem[]>>;
  setDeviceSettings: React.Dispatch<React.SetStateAction<OnePlusDeviceSettings>>;
  setCapsulePrefs: React.Dispatch<React.SetStateAction<CapsulePrefs>>;
  setSelectedLogoId: React.Dispatch<React.SetStateAction<string>>;
  setQuietMode: React.Dispatch<React.SetStateAction<QuietModeType>>;
  setQuietUntilTs: React.Dispatch<React.SetStateAction<number | null>>;
  setQuietRemainingSec: React.Dispatch<React.SetStateAction<number>>;
  setAdhanOverrideSilent: React.Dispatch<React.SetStateAction<boolean>>;
  setSanctuaryOverrideUntilMs: React.Dispatch<React.SetStateAction<number>>;
  setTravelState: React.Dispatch<React.SetStateAction<TravelState>>;
  setChatMessages: React.Dispatch<React.SetStateAction<PersistedChatMessage[]>>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export async function hydrateDriveBackup(token: string, ctx: HydrateDriveCtx): Promise<boolean> {
  const session = ctx.account?.current;
  if (ctx.account && !session) return false;
  const backup = await loadFromGoogleDriveAppData(token);
  if (ctx.account && ctx.account.current !== session) return false;
  if (!backup) {
    ctx.hasHydratedGoogleDriveRef.current = true;
    return true;
  }

  if (session) {
    session.drive(backup, (filtered) => {
      if (ctx.account?.current === session) applyDriveBackup(filtered, ctx);
    });
    return true;
  }
  return applyDriveBackup(backup, ctx);
}

function applyDriveBackup(backup: FullDayRhythmCloudBackup, ctx: HydrateDriveCtx): boolean {
  const migratedBackup = migrateAppState(backup);
  const remoteUpdatedAt = typeof backup.updatedAtMs === 'number' ? backup.updatedAtMs : 0;

  if (backup.lifeProfile && Date.now() >= ctx.localWriteLockUntilRef.current) {
    let localProfileUpdatedAt = 0;
    try { localProfileUpdatedAt = Number(localStorage.getItem('dayrhythm_life_profile_updated_at_v1') || 0); } catch { localProfileUpdatedAt = 0; }
    if (remoteUpdatedAt > localProfileUpdatedAt || localProfileUpdatedAt === 0) {
      const cleanProfile = sanitizeLifeProfile(migratedBackup.lifeProfile);
      ctx.lifeProfileRef.current = cleanProfile;
      ctx.setLifeProfile(cleanProfile);
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, schemaVersion: SCHEMA_VERSION, lifeProfile: cleanProfile }));
        localStorage.setItem('dayrhythm_life_profile_updated_at_v1', String(remoteUpdatedAt || Date.now()));
      } catch { /* ignore */ }
    }
  }

  if (Array.isArray(backup.medications)) {
    const bAny = backup as FullDayRhythmCloudBackup & { medicationsUpdatedAt?: number; deletedMedicationIds?: string[] };
    const remoteMedsUpdatedAt = typeof bAny.medicationsUpdatedAt === 'number' ? bAny.medicationsUpdatedAt : remoteUpdatedAt;
    const localMedsUpdatedAt = loadMedicationsUpdatedAt();
    const mergedDeleted = Array.from(
      new Set([...loadDeletedMedicationIds(), ...(Array.isArray(bAny.deletedMedicationIds) ? bAny.deletedMedicationIds : [])])
    ).slice(-100);
    try { localStorage.setItem(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(mergedDeleted)); } catch { /* ignore */ }
    const deletedSet = new Set(mergedDeleted);
    const shouldApplyMeds =
      (remoteMedsUpdatedAt === 0 &&
        localMedsUpdatedAt === 0 &&
        !(backup.medications.length === 0 && ctx.medicationsRef.current.length > 0)) ||
      (remoteMedsUpdatedAt > 0 && remoteMedsUpdatedAt >= localMedsUpdatedAt);
    if (shouldApplyMeds) {
      const cleanMeds = backup.medications.map((m) => sanitizeMedicationItem(m)).filter((m) => !deletedSet.has(m.id));
      ctx.medicationsRef.current = cleanMeds;
      ctx.setMedications(cleanMeds);
      try {
        localStorage.setItem(MEDS_STORAGE_KEY, JSON.stringify(cleanMeds));
        localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(remoteMedsUpdatedAt || Date.now()));
      } catch { /* ignore */ }
    } else if (mergedDeleted.length > 0) {
      ctx.setMedications((prev) => prev.filter((m) => !deletedSet.has(m.id)));
    }
  }

  const driveHistory = backup.hydrationHistory;
  if (Array.isArray(driveHistory) && driveHistory.length === 7) {
    // Merge, never replace: cups logged here survive an older copy. The autosave effect persists it.
    ctx.setHydrationHistory((prev) => mergeHydrationHistory(prev, driveHistory));
  }
  if (Array.isArray(backup.creativeActivities)) {
    const cleanCreative = backup.creativeActivities.map((a) => sanitizeCreativeActivityItem(a));
    ctx.setCreativeActivities(cleanCreative);
    try { localStorage.setItem(CREATIVE_STORAGE_KEY, JSON.stringify(cleanCreative)); } catch { /* ignore */ }
  }
  if (Array.isArray(backup.habits)) {
    const meta = backup as FullDayRhythmCloudBackup & { habitsUpdatedAt?: number; deletedHabitIds?: string[] };
    const deletedHabitIds = mergeDeletedHabitIds(meta.deletedHabitIds);
    if (isStaleHabitList(meta.habitsUpdatedAt)) {
      ctx.setHabits((prev) => filterDeletedHabits(prev, deletedHabitIds));
    } else {
      const cleanHabits = filterDeletedHabits(backup.habits.map((h) => sanitizeDynamicHabit(h)), deletedHabitIds);
      ctx.setHabits(cleanHabits);
      storeHabitsUpdatedAt(meta.habitsUpdatedAt);
      try { localStorage.setItem(HABITS_STORAGE_KEY, JSON.stringify(cleanHabits)); } catch { /* ignore */ }
    }
  }
  if (Array.isArray(backup.memories)) {
    const cleanMemories = backup.memories.map((m) => sanitizeMemoryItem(m));
    ctx.setMemories(cleanMemories);
    try { localStorage.setItem(MEMORIES_STORAGE_KEY, JSON.stringify(cleanMemories)); } catch { /* ignore */ }
  }
  mergeDayTasksFromBackup(backup.dayTasks, backup.dayTaskLists);
  // Device-only settings: an automatic restore fills them once, it never overrides this device.
  if (backup.deviceSettings && !isLocalOnlyMigrated('deviceSettings') && Date.now() >= ctx.localWriteLockUntilRef.current) {
    const cleanDev = sanitizeDeviceSettings(backup.deviceSettings);
    ctx.setDeviceSettings(cleanDev);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, deviceSettings: cleanDev }));
    } catch { /* ignore */ }
  }
  const legacyCapsule = backup.capsulePrefs && !isLocalOnlyMigrated('capsule') ? backup.capsulePrefs : undefined;
  const incomingSoundKey =
    typeof backup.capsuleSoundKey === 'string' && backup.capsuleSoundKey.trim()
      ? normalizeCapsuleSoundKey(backup.capsuleSoundKey)
      : typeof backup.capsulePrefs?.soundKey === 'string' && backup.capsulePrefs.soundKey.trim()
        ? normalizeCapsuleSoundKey(backup.capsulePrefs.soundKey)
        : undefined;
  if (legacyCapsule || incomingSoundKey) {
    ctx.setCapsulePrefs((prev) => {
      const next: CapsulePrefs = {
        orientation: legacyCapsule?.orientation === 'vertical' || legacyCapsule?.orientation === 'horizontal'
          ? legacyCapsule.orientation
          : prev.orientation,
        size: legacyCapsule?.size === 'sm' || legacyCapsule?.size === 'md' || legacyCapsule?.size === 'lg'
          ? legacyCapsule.size
          : prev.size,
        soundKey: incomingSoundKey ?? prev.soundKey,
      };
      try { window.localStorage.setItem(CAPSULE_PREFS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }
  if (backup.selectedLogoId) {
    ctx.setSelectedLogoId(backup.selectedLogoId);
    try { window.localStorage.setItem(SELECTED_LOGO_STORAGE_KEY, backup.selectedLogoId); } catch { /* ignore */ }
  }

  const incomingQuiet = readQuietSyncFields(backup);
  if (incomingQuiet && Date.now() >= ctx.localWriteLockUntilRef.current) {
    const stored = readStoredQuiet();
    const { quietMode, quietUntilTs, quietModeUpdatedAt } = incomingQuiet;
    const next = pickIncomingQuiet(
      { mode: quietMode, untilTs: quietUntilTs, updatedAt: quietModeUpdatedAt },
      { mode: ctx.quietModeRef.current, untilTs: stored.untilTs, updatedAt: stored.updatedAt }
    );
    if (next) {
      ctx.quietModeRef.current = next.mode;
      ctx.setQuietMode(next.mode);
      ctx.setQuietUntilTs(next.untilTs);
      ctx.setQuietRemainingSec(next.remainingSec);
      writeStoredQuiet(next.mode, next.untilTs, quietModeUpdatedAt);
    }
  }
  if (typeof backup.adhanOverrideSilent === 'boolean') ctx.setAdhanOverrideSilent(backup.adhanOverrideSilent);
  const backupWithSanctuary = backup as FullDayRhythmCloudBackup & { sanctuaryOverrideUntilMs?: number };
  if (typeof backupWithSanctuary.sanctuaryOverrideUntilMs === 'number' && Date.now() >= ctx.localWriteLockUntilRef.current) {
    const incomingUntil = Math.max(0, Math.round(backupWithSanctuary.sanctuaryOverrideUntilMs));
    const effectiveUntil = incomingUntil > Date.now() ? incomingUntil : 0;
    if (effectiveUntil !== ctx.sanctuaryOverrideUntilMsRef.current) {
      ctx.sanctuaryOverrideUntilMsRef.current = effectiveUntil;
      ctx.setSanctuaryOverrideUntilMs(effectiveUntil);
      ctx.lastScheduledAlarmsJsonRef.current = '';
      try {
        if (effectiveUntil > 0) localStorage.setItem('dayrhythm_sanctuary_override_until_v1', String(effectiveUntil));
        else localStorage.removeItem('dayrhythm_sanctuary_override_until_v1');
      } catch { /* ignore */ }
    }
  }
  const backupWithTravel = backup as FullDayRhythmCloudBackup & { travelState?: TravelState };
  if (backupWithTravel.travelState && Date.now() >= ctx.localWriteLockUntilRef.current) {
    const cleanDriveTravel = sanitizeTravelState(migratedBackup.travelState);
    const localTravelTs = ctx.travelStateRef.current.updatedAt ?? 0;
    if ((cleanDriveTravel.updatedAt ?? 0) > localTravelTs || localTravelTs === 0) {
      ctx.travelStateRef.current = cleanDriveTravel;
      ctx.setTravelState(cleanDriveTravel);
      try { localStorage.setItem(ctx.TRAVEL_STATE_STORAGE_KEY, JSON.stringify(cleanDriveTravel)); } catch { /* ignore */ }
    }
  }
  if (Array.isArray(backup.chatMessages) && backup.chatMessages.length > 0) {
    ctx.setChatMessages(backup.chatMessages);
    try { localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(backup.chatMessages.slice(-100))); } catch { /* ignore */ }
  }
  ctx.setGoogleDriveSynced(true);
  ctx.showToast('✓ تمت استعادة إعدادات ودستور حساب Google بالكامل', 'success');
  ctx.hasHydratedGoogleDriveRef.current = true;
  return true;
}

import { sanitizeEventOverlap } from '../engines/rhythm/eventOverlapPrefs';
import { VALID_QUIET_MODES } from './typesAndDefaults';
import { sanitizePhoneBattery, sanitizeSyncSignal } from './fieldSanitizers';
import { sanitizeMedicationId } from './medSanitizers';
import { DATE_KEY_RE } from './sanitizeShared';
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

import { VALID_THEMES, sanitizeAppSyncSettings, type SyncedRhythmPayload } from './typesAndDefaults';
import { VALID_CADENCES, clampInt, sanitizeWeekdayList } from './fieldSanitizers';
import { sanitizeDeviceSettings, sanitizeLifeProfile } from './profileSanitizers';
import { sanitizeMedicationItem } from './medSanitizers';
import { sanitizeSpecialFastDecisions } from '../utils/specialFastDecisions';
import { sanitizeSunlightSettings } from '../engines/sunlight/sunlightSettings';
import { cleanDeletedHabitIds } from '../utils/deletedHabits';

import { sanitizeCreativeActivityId, sanitizeCreativeActivityItem } from './creativeSanitizers';
export { sanitizeCreativeActivityId, sanitizeCreativeActivityItem };

import { sanitizeDynamicHabit, sanitizeHabitId } from './sanitizeHabit';
import { MAX_TOMBSTONES } from '../utils/entityTombstones';
export { sanitizeDynamicHabit, sanitizeHabitId };

export function sanitizeUiPrefs(raw: unknown): UiPrefs | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const selectedLogoId = String(obj.selectedLogoId ?? '').trim().slice(0, 40);
  const { capsuleOrientation: o, capsuleSize: z } = obj;
  const capsuleOrientation = o === 'vertical' || o === 'horizontal' ? o : undefined;
  const capsuleSize = z === 'sm' || z === 'md' || z === 'lg' ? z : undefined;
  const rawCloudApiUrl =
    typeof obj.cloudApiUrl === 'string' ? obj.cloudApiUrl.trim().replace(/\/+$/, '').slice(0, 240) : '';
  const cloudApiUrl =
    rawCloudApiUrl && /^https?:\/\//i.test(rawCloudApiUrl) ? rawCloudApiUrl : undefined;
  const capsuleSoundKey =
    typeof obj.capsuleSoundKey === 'string' && obj.capsuleSoundKey.trim()
      ? obj.capsuleSoundKey.trim().slice(0, 24)
      : undefined;
  const timelineView = obj.timelineView === 'grid' || obj.timelineView === 'list' ? obj.timelineView : undefined;
  const showSystemEvents = typeof obj.showSystemEvents === 'boolean' ? obj.showSystemEvents : undefined;
  const eventOverlap = sanitizeEventOverlap(obj.eventOverlap);
  if (
    !eventOverlap && !selectedLogoId && !capsuleOrientation && !capsuleSize &&
    !capsuleSoundKey && !timelineView && showSystemEvents === undefined && !cloudApiUrl
  ) {
    return undefined;
  }
  return {
    ...(selectedLogoId ? { selectedLogoId } : {}),
    ...(capsuleOrientation ? { capsuleOrientation } : {}),
    ...(capsuleSize ? { capsuleSize } : {}),
    ...(capsuleSoundKey ? { capsuleSoundKey } : {}),
    ...(timelineView ? { timelineView } : {}),
    ...(showSystemEvents !== undefined ? { showSystemEvents } : {}),
    ...(cloudApiUrl ? { cloudApiUrl } : {}),
    ...(eventOverlap && { eventOverlap }),
  };
}

function sanitizeDateStamps(raw: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string' && DATE_KEY_RE.test(e[1]))
  );
}

export function sanitizeRhythmPayload(payload: SyncedRhythmPayload): SyncedRhythmPayload {
  const dateOk = DATE_KEY_RE.test(payload.hydrationDateKey);
  const safeDateKey = dateOk
    ? payload.hydrationDateKey
    : new Date().toISOString().slice(0, 10);

  const rawWeekly = Array.isArray(payload.hydrationWeeklyCounts)
    ? payload.hydrationWeeklyCounts
    : [];
  const safeWeekly = Array.from({ length: 7 }, (_, i) =>
    clampInt(rawWeekly[i], 0, 40, 0)
  );
  const safeSlotOpIds = Array.isArray(payload.hydrationSlotOpIds)
    ? payload.hydrationSlotOpIds.slice(0, 40).map((s) => (typeof s === 'string' ? s.slice(0, 48) : ''))
    : undefined;
  const safeRemovedOpIds = Array.isArray(payload.hydrationRemovedOpIds)
    ? payload.hydrationRemovedOpIds
        .slice(-80)
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.slice(0, 48))
    : undefined;
  const safeHydrationUpdatedAtMs =
    typeof payload.hydrationUpdatedAtMs === 'number' && Number.isFinite(payload.hydrationUpdatedAtMs)
      ? Math.max(0, Math.round(payload.hydrationUpdatedAtMs))
      : undefined;

  const safeQuiet: QuietModeType | undefined =
    payload.quietMode && VALID_QUIET_MODES.includes(payload.quietMode)
      ? payload.quietMode
      : undefined;
  const safeTheme: SurfaceTheme | undefined =
    payload.surfaceTheme === undefined
      ? undefined
      : VALID_THEMES.includes(payload.surfaceTheme) ? payload.surfaceTheme : 'amoled';

  const cleanSignal = sanitizeSyncSignal(payload.syncSignal);
  const cleanBattery = sanitizePhoneBattery(payload.phoneBattery);
  const cleanUiPrefs = sanitizeUiPrefs(payload.uiPrefs);
  const cleanAppSettings = sanitizeAppSyncSettings(payload.appSettings);
  const safeMedications = Array.isArray(payload.medications)
    ? payload.medications.slice(0, 100).map((m) => sanitizeMedicationItem(m))
    : undefined;
  const safeMedicationsUpdatedAt =
    typeof payload.medicationsUpdatedAt === 'number' && Number.isFinite(payload.medicationsUpdatedAt)
      ? Math.max(0, Math.round(payload.medicationsUpdatedAt))
      : undefined;
  const safeDeletedMedicationIds = Array.isArray(payload.deletedMedicationIds)
    ? payload.deletedMedicationIds
        .slice(-MAX_TOMBSTONES)
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => sanitizeMedicationId(s))
    : undefined;
  const safeHabits = Array.isArray(payload.habits)
    ? payload.habits.slice(0, 100).map((h) => sanitizeDynamicHabit(h))
    : undefined;

  return {
    hydrationDateKey: safeDateKey,
    cupsLogged: clampInt(payload.cupsLogged, 0, 40, 0),
    targetCups: clampInt(payload.targetCups, 1, 40, 13),
    hydrationWeeklyCounts: safeWeekly,
    ...(safeSlotOpIds ? { hydrationSlotOpIds: safeSlotOpIds } : {}),
    ...(safeRemovedOpIds ? { hydrationRemovedOpIds: safeRemovedOpIds } : {}),
    ...(safeHydrationUpdatedAtMs !== undefined ? { hydrationUpdatedAtMs: safeHydrationUpdatedAtMs } : {}),
    ...(payload.dailyCommitmentDays !== undefined ? {
      dailyCommitmentDays: clampInt(payload.dailyCommitmentDays, 0, 10000, 0),
      dailyCommitmentDoneToday: Boolean(payload.dailyCommitmentDoneToday),
      waterTargetDays: clampInt(payload.waterTargetDays, 0, 10000, 0),
      waterTargetDoneToday: Boolean(payload.waterTargetDoneToday),
    } : {}),
    ...(safeQuiet !== undefined ? { quietMode: safeQuiet } : {}),
    adhanOverrideSilent: Boolean(payload.adhanOverrideSilent),
    ...(safeTheme ? { surfaceTheme: safeTheme } : {}),
    ...(payload.deviceSettings ? { deviceSettings: sanitizeDeviceSettings(payload.deviceSettings) } : {}),
    lifeProfile: sanitizeLifeProfile(payload.lifeProfile),
    ...(cleanSignal ? { syncSignal: cleanSignal } : {}),
    ...(cleanBattery ? { phoneBattery: cleanBattery } : {}),
    ...(cleanUiPrefs ? { uiPrefs: cleanUiPrefs } : {}),
    ...(cleanAppSettings ? { appSettings: cleanAppSettings } : {}),
    ...(safeMedications ? { medications: safeMedications } : {}),
    ...(safeMedicationsUpdatedAt !== undefined ? { medicationsUpdatedAt: safeMedicationsUpdatedAt } : {}),
    ...(safeDeletedMedicationIds ? { deletedMedicationIds: safeDeletedMedicationIds } : {}),
    ...(safeHabits ? { habits: safeHabits } : {}),
    ...(typeof payload.habitsUpdatedAt === 'number' && Number.isFinite(payload.habitsUpdatedAt)
      ? { habitsUpdatedAt: Math.max(0, Math.round(payload.habitsUpdatedAt)) }
      : {}),
    ...(Array.isArray(payload.deletedHabitIds) ? { deletedHabitIds: cleanDeletedHabitIds(payload.deletedHabitIds) } : {}),
    ...(payload.completedOverrideDates ? { completedOverrideDates: sanitizeDateStamps(payload.completedOverrideDates) } : {}),
    ...(payload.specialFastDecisions ? { specialFastDecisions: sanitizeSpecialFastDecisions(payload.specialFastDecisions) } : {}),
    ...(payload.sunlightSettings ? { sunlightSettings: sanitizeSunlightSettings(payload.sunlightSettings) } : {}),
    ...(typeof payload.sunlightSettingsUpdatedAt === 'number' ? { sunlightSettingsUpdatedAt: payload.sunlightSettingsUpdatedAt } : {}),
  };
}


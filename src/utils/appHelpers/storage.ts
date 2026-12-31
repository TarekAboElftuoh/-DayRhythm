import {
  CalendarActionProposal,
  CalendarTombstone,
  CreativeActivityItem,
  DynamicHabit,
  GoogleCalendarEventItem,
  HydrationDayLog,
  MemoryItem,
  PeriodicRitualStatus,
  ScheduleBlock,
  SharedChangelogEntry,
  SilentNotificationItem,
  TaskActionProposal,
} from '../../types/dayrhythm';
import type { CapsulePrefs } from '../../components/FloatingPiPCapsule';
import { normalizeCapsuleSoundKey } from '../../components/pip/types';
import { DEFAULT_CREATIVE_ACTIVITIES, DEFAULT_HABITS, DEFAULT_MEMORIES, type SyncedRhythmPayload } from '../../firebase/typesAndDefaults';
import { sanitizeCreativeActivityItem, sanitizeDynamicHabit } from '../../firebase/habitSanitizers';
import { sanitizeMemoryItem } from '../../firebase/memoriesRepo';
import { MEDS_STORAGE_KEY } from '../../hooks/useMedications';
import {
  getDateIsoInTimeZone,
  getNowMinutesInTimeZone,
  getTimeZoneOffsetString,
  parseIsoToTimeZoneInfo,
} from '../../engines/prayerEngine';
import { clearGeminiClientCache } from '../../services/api/cache';
import { AI_CONTEXT_PREFIX, AI_MODE_PREFIX } from '../../ai/memory/accountScope';
import { CHAT_STORAGE_KEY } from './welcomeMessage';
import { SCHEMA_VERSION } from '../schemaMigration';
import { CORRUPT_COPY_PREFIX, storedRows } from '../corruptCopy';
import { writeStorage } from '../persistedSetter';
import { filterDeletedHabits, HABITS_DELETED_IDS_STORAGE_KEY, HABITS_UPDATED_AT_STORAGE_KEY } from '../deletedHabits';

export { CHAT_STORAGE_KEY, WELCOME_MESSAGE, loadSavedChats } from './welcomeMessage';

export const STORAGE_KEY = 'dayrhythm_state_v3';
export const CREATIVE_STORAGE_KEY = 'dayrhythm_creative_v1';
export const HABITS_STORAGE_KEY = 'dayrhythm_habits_v1';
export const MEMORIES_STORAGE_KEY = 'dayrhythm_memories_v1';
export const SILENT_NOTIFS_STORAGE_KEY = 'dayrhythm_silent_notifs_v1';
export const WATER_REMINDER_STORAGE_KEY = 'dayrhythm_water_reminders_v1';
export const ACTIVE_UID_STORAGE_KEY = 'dayrhythm_active_uid_v1';
export const SMART_CHARGE_KEEP_KEY = 'dayrhythm_smart_charge_keep_until_unplugged_v1';
export const OFFLINE_CAL_PREFIX = 'dayrhythm_offline_cal_v1_';
export const OFFLINE_TASKS_PREFIX = 'dayrhythm_offline_tasks_v1_';
export const OFFLINE_GMAIL_PREFIX = 'dayrhythm_offline_gmail_v1_';
export const CAPSULE_PREFS_STORAGE_KEY = 'dayrhythm_capsule_prefs_v1';
export const PRE_RESTORE_SNAPSHOT_KEY = 'dayrhythm_pre_restore_snapshot_v1';

/**
 * Personal data cleared on sign-out and account switches. Theme, device id and Google auth keys are left alone
 * (auth is cleared by sign-out itself; on account switch it already belongs to the new user).
 */
const PERSONAL_KEYS = [
  'dr.deferredBlockStarts.v1',
  PRE_RESTORE_SNAPSHOT_KEY, 'dayrhythm_quarantine_v1',
  STORAGE_KEY, MEDS_STORAGE_KEY, CREATIVE_STORAGE_KEY, HABITS_STORAGE_KEY,
  MEMORIES_STORAGE_KEY, CHAT_STORAGE_KEY, SILENT_NOTIFS_STORAGE_KEY, ACTIVE_UID_STORAGE_KEY,
  'dayrhythm_google_offline_queue_v1', // literal: googleActions imports this module
  'dayrhythm_google_failed_edits_v1',
  'dr.dayTasks.v1', 'dr.dayTaskLists.v1', 'dr.dayTaskListsSeeded.v1', 'dr.dayTasksGuest.v1',
  'dr.emojiCache.v1',
  'dayrhythm_chat_offline_queue_v1',
  'dayrhythm_gemini_api_key_v1',
  'dayrhythm_gdrive_appdata_file_id_v1',
  'dayrhythm_medications_updated_at_v1',
  'dayrhythm_deleted_medication_ids_v1',
  HABITS_DELETED_IDS_STORAGE_KEY,
  HABITS_UPDATED_AT_STORAGE_KEY,
  'dayrhythm_special_fast_decisions_v1',
  'dayrhythm_completed_overrides_v1',
  'dayrhythm_sunlight_settings_v1',
  'dayrhythm_sunlight_updated_at_v1',
  'dayrhythm_travel_state_v1',
  'dayrhythm_weather_v2',
  'dayrhythm_life_profile_updated_at_v1',
  'dayrhythm_skip_pattern_counts_v1',
  'dayrhythm_magnet_ring_v1',
  'dayrhythm_sanctuary_override_until_v1',
  'dayrhythm_firestore_updated_at_v1', // literal: useSunlightAndUiRefs imports this module
];

const PERSONAL_KEY_PREFIXES = [OFFLINE_CAL_PREFIX, OFFLINE_TASKS_PREFIX, OFFLINE_GMAIL_PREFIX, 'dayrhythm_spirc_pending_ops_',
  'dayrhythm_spirc_last_server_seq_', // the rows behind the cursor are wiped, so the next sign-in must replay them
  AI_CONTEXT_PREFIX, AI_MODE_PREFIX, CORRUPT_COPY_PREFIX];
/** Autosave of the core state; keeps `schemaVersion` and any field it doesn't own. A full disk retries. */
export function saveCoreStateSnapshot(snapshot: Record<string, unknown>): void {
  try {
    let saved: Record<string, unknown> = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') ?? {};
    } catch {
      // a corrupted save is simply replaced
    }
    writeStorage(STORAGE_KEY, JSON.stringify({ ...saved, schemaVersion: SCHEMA_VERSION, ...snapshot }));
  } catch {
    // unserializable or unavailable storage
  }
}

export function loadSavedCapsulePrefs(): CapsulePrefs {
  try {
    const raw = localStorage.getItem(CAPSULE_PREFS_STORAGE_KEY);
    if (!raw) return { orientation: 'horizontal', size: 'md' };
    const parsed = JSON.parse(raw) as Partial<CapsulePrefs>;
    return {
      orientation: parsed.orientation === 'vertical' ? 'vertical' : 'horizontal',
      size: parsed.size === 'sm' || parsed.size === 'lg' ? parsed.size : 'md',
      ...(typeof parsed.soundKey === 'string' ? { soundKey: normalizeCapsuleSoundKey(parsed.soundKey) } : {}),
    };
  } catch {
    return { orientation: 'horizontal', size: 'md' };
  }
}

export function formatUtcOffsetForIso(timeZone: string): string {
  return getTimeZoneOffsetString(timeZone);
}

export function saveOfflineWorkspaceCache<T>(prefix: string, uid: string | null | undefined, data: T): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${prefix}${uid}`, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function loadOfflineWorkspaceCache<T>(prefix: string, uid: string | null | undefined): T | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${prefix}${uid}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function hasActiveSignedInSession(): boolean {
  try {
    return Boolean(localStorage.getItem(ACTIVE_UID_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function clearAllPersonalLocalStorage(): void {
  try {
    PERSONAL_KEYS.forEach((k) => localStorage.removeItem(k));
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && PERSONAL_KEY_PREFIXES.some((prefix) => k.startsWith(prefix))) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
    clearGeminiClientCache();
  } catch {
    // ignore storage cleanup errors
  }
}

export function loadSavedCreativeActivities(): CreativeActivityItem[] {
  try {
    const raw = localStorage.getItem(CREATIVE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return storedRows(parsed).map((a) => sanitizeCreativeActivityItem(a));
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_CREATIVE_ACTIVITIES;
}

export function loadSavedHabits(): DynamicHabit[] {
  try {
    const raw = localStorage.getItem(HABITS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return filterDeletedHabits(storedRows(parsed).map((h) => sanitizeDynamicHabit(h)));
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_HABITS;
}

export function loadSavedMemories(): MemoryItem[] {
  try {
    const raw = localStorage.getItem(MEMORIES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return storedRows(parsed).map((m) => sanitizeMemoryItem(m));
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_MEMORIES;
}

export function loadSavedSilentNotifications(): SilentNotificationItem[] {
  try {
    const raw = localStorage.getItem(SILENT_NOTIFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((n): n is SilentNotificationItem => Boolean(n) && typeof n === 'object')
          .slice(0, 25);
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

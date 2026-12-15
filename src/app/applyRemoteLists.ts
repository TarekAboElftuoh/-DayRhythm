import { applyEventOverlap } from '../engines/rhythm/eventOverlapPrefs';
import type React from 'react';
import { sanitizeCreativeActivityItem, sanitizeDynamicHabit, sanitizeUiPrefs } from '../firebase/habitSanitizers';
import { sanitizeMedicationItem } from '../firebase/medSanitizers';
import { sanitizeMemoryItem } from '../firebase/memoriesRepo';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import {
  loadDeletedMedicationIds,
  loadMedicationsUpdatedAt,
  MEDS_DELETED_IDS_STORAGE_KEY,
  MEDS_STORAGE_KEY,
  MEDS_UPDATED_AT_STORAGE_KEY,
} from '../hooks/useMedications';
import { DEFAULT_TZ, getDateIsoInTimeZone } from '../engines/prayerEngine';
import { filterDeletedHabits, isStaleHabitList, mergeDeletedHabitIds, storeHabitsUpdatedAt } from '../utils/deletedHabits';
import { applyRemoteHydration } from '../engines/hydration/hydrationRemoteDays';
import { syncSavedCloudApiUrlFromRemote } from '../services/api/transport';
import { getLast7DayLabels } from '../utils/appHelpers/hydration';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import { normalizeCapsuleSoundKey } from '../components/pip/types';
import {
  SHOW_SYSTEM_EVENTS_STORAGE_KEY,
  TIMELINE_PREFS_REMOTE_EVENT,
  TIMELINE_VIEW_STORAGE_KEY,
  type TimelinePrefsPatch,
} from '../components/timeline/useTimelineViewMode';
import type {
  CreativeActivityItem,
  DualStreaks,
  DynamicHabit,
  HydrationDayLog,
  MedicationItem,
  MemoryItem,
} from '../types/dayrhythm';

export interface ApplyRemoteListsCtx {
  activeTimeZone: string;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  medicationsRef: React.MutableRefObject<MedicationItem[]>;
  memoriesRef: React.MutableRefObject<MemoryItem[]>;
  lastSyncedMemoriesSigRef: React.MutableRefObject<string>;
  creativeActivitiesRef: React.MutableRefObject<CreativeActivityItem[]>;
  lastSyncedCreativeSigRef: React.MutableRefObject<string>;
  habitsRef: React.MutableRefObject<DynamicHabit[]>;
  lastSyncedHabitsSigRef: React.MutableRefObject<string>;
  selectedLogoIdRef: React.MutableRefObject<string>;
  capsulePrefsRef: React.MutableRefObject<CapsulePrefs>;
  hydrationHistoryRef: React.MutableRefObject<HydrationDayLog[]>;
  setMedications: React.Dispatch<React.SetStateAction<MedicationItem[]>>;
  setMemories: React.Dispatch<React.SetStateAction<MemoryItem[]>>;
  setCreativeActivities: React.Dispatch<React.SetStateAction<CreativeActivityItem[]>>;
  setHabits: React.Dispatch<React.SetStateAction<DynamicHabit[]>>;
  setSelectedLogoId: React.Dispatch<React.SetStateAction<string>>;
  setCapsulePrefs: React.Dispatch<React.SetStateAction<CapsulePrefs>>;
  setStreaks: React.Dispatch<React.SetStateAction<DualStreaks>>;
  setHydrationHistory: React.Dispatch<React.SetStateAction<HydrationDayLog[]>>;
  MEMORIES_STORAGE_KEY: string;
  CREATIVE_STORAGE_KEY: string;
  HABITS_STORAGE_KEY: string;
  SELECTED_LOGO_STORAGE_KEY: string;
  CAPSULE_PREFS_STORAGE_KEY: string;
}

export function applyRemoteListsAndHydration(
  remote: SyncedRhythmPayload & {
    medications?: MedicationItem[];
    creativeActivities?: CreativeActivityItem[];
    habits?: DynamicHabit[];
    memories?: MemoryItem[];
  },
  ctx: ApplyRemoteListsCtx
): void {
  if (Array.isArray(remote.medications)) {
    const rMedsMeta = remote as { medicationsUpdatedAt?: number; deletedMedicationIds?: string[]; updatedAtMs?: number };
    const remoteMedsUpdatedAt =
      typeof rMedsMeta.medicationsUpdatedAt === 'number'
        ? rMedsMeta.medicationsUpdatedAt
        : typeof rMedsMeta.updatedAtMs === 'number'
          ? rMedsMeta.updatedAtMs
          : 0;
    const localMedsUpdatedAt = loadMedicationsUpdatedAt();
    const mergedDeleted = Array.from(new Set([...loadDeletedMedicationIds(), ...(Array.isArray(rMedsMeta.deletedMedicationIds) ? rMedsMeta.deletedMedicationIds : [])])).slice(-100);
    try { localStorage.setItem(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(mergedDeleted)); } catch { /* ignore */ }
    const deletedSet = new Set(mergedDeleted);
    const shouldApplyMeds =
      (remoteMedsUpdatedAt === 0 &&
        localMedsUpdatedAt === 0 &&
        !(remote.medications.length === 0 && ctx.medicationsRef.current.length > 0)) ||
      (remoteMedsUpdatedAt > 0 && remoteMedsUpdatedAt >= localMedsUpdatedAt);
    if (shouldApplyMeds) {
      const cleanMeds = remote.medications
        .map((med) => sanitizeMedicationItem(med, ctx.medicationsRef.current.find((local) => local.id === med.id)))
        .filter((med) => !deletedSet.has(med.id));
      const sig = JSON.stringify(cleanMeds);
      if (sig !== JSON.stringify(ctx.medicationsRef.current)) {
        ctx.medicationsRef.current = cleanMeds;
        ctx.setMedications(cleanMeds);
        try {
          localStorage.setItem(MEDS_STORAGE_KEY, sig);
          if (remoteMedsUpdatedAt > 0) localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(remoteMedsUpdatedAt));
        } catch { /* ignore */ }
      }
    } else if (mergedDeleted.length > 0) {
      const filtered = ctx.medicationsRef.current.filter((m) => !deletedSet.has(m.id));
      if (filtered.length !== ctx.medicationsRef.current.length) {
        ctx.medicationsRef.current = filtered;
        ctx.setMedications(filtered);
        try { localStorage.setItem(MEDS_STORAGE_KEY, JSON.stringify(filtered)); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(remote.memories)) {
    const cleanMems = remote.memories.map((m) => sanitizeMemoryItem(m));
    const sig = JSON.stringify(cleanMems);
    if (sig !== JSON.stringify(ctx.memoriesRef.current)) {
      ctx.lastSyncedMemoriesSigRef.current = sig;
      ctx.memoriesRef.current = cleanMems;
      ctx.setMemories(cleanMems);
      try { localStorage.setItem(ctx.MEMORIES_STORAGE_KEY, sig); } catch { /* ignore */ }
    }
  }

  if (Array.isArray(remote.creativeActivities)) {
    const cleanCreatives = remote.creativeActivities.map((c) => sanitizeCreativeActivityItem(c));
    const sig = JSON.stringify(cleanCreatives);
    if (sig !== JSON.stringify(ctx.creativeActivitiesRef.current)) {
      ctx.lastSyncedCreativeSigRef.current = sig;
      ctx.creativeActivitiesRef.current = cleanCreatives;
      ctx.setCreativeActivities(cleanCreatives);
      try { localStorage.setItem(ctx.CREATIVE_STORAGE_KEY, sig); } catch { /* ignore */ }
    }
  }

  const habitsMeta = remote as { deletedHabitIds?: string[]; habitsUpdatedAt?: number };
  const deletedHabitIds = mergeDeletedHabitIds(habitsMeta.deletedHabitIds);
  const freshHabits = Array.isArray(remote.habits) && !isStaleHabitList(habitsMeta.habitsUpdatedAt) ? remote.habits : null;
  if (freshHabits) storeHabitsUpdatedAt(habitsMeta.habitsUpdatedAt);
  // A stale or missing list still has to honour deletions made elsewhere.
  if (freshHabits || deletedHabitIds.length > 0) {
    const cleanHabits = filterDeletedHabits(
      freshHabits
        ? freshHabits.map((habit) => sanitizeDynamicHabit(habit, ctx.habitsRef.current.find((local) => local.id === habit.id)))
        : ctx.habitsRef.current,
      deletedHabitIds
    );
    const sig = JSON.stringify(cleanHabits);
    if (sig !== JSON.stringify(ctx.habitsRef.current)) {
      ctx.lastSyncedHabitsSigRef.current = sig;
      ctx.habitsRef.current = cleanHabits;
      ctx.setHabits(cleanHabits);
      try { localStorage.setItem(ctx.HABITS_STORAGE_KEY, sig); } catch { /* ignore */ }
    }
  }

  if (remote.uiPrefs) {
    const cleanUi = sanitizeUiPrefs(remote.uiPrefs);
    if (cleanUi) {
      if (cleanUi.selectedLogoId && cleanUi.selectedLogoId !== ctx.selectedLogoIdRef.current) {
        ctx.selectedLogoIdRef.current = cleanUi.selectedLogoId;
        ctx.setSelectedLogoId(cleanUi.selectedLogoId);
      }
      const curCaps = ctx.capsulePrefsRef.current;
      const nextCaps = {
        orientation: cleanUi.capsuleOrientation ?? curCaps.orientation,
        size: cleanUi.capsuleSize ?? curCaps.size,
        soundKey: normalizeCapsuleSoundKey(cleanUi.capsuleSoundKey ?? curCaps.soundKey),
      } as const;
      if (
        nextCaps.orientation !== curCaps.orientation || nextCaps.size !== curCaps.size ||
        nextCaps.soundKey !== curCaps.soundKey
      ) {
        ctx.capsulePrefsRef.current = nextCaps;
        ctx.setCapsulePrefs(nextCaps);
      }
      if (cleanUi.cloudApiUrl) {
        syncSavedCloudApiUrlFromRemote(cleanUi.cloudApiUrl);
      }
      const timelinePatch: TimelinePrefsPatch = {};
      if (cleanUi.timelineView) {
        timelinePatch.timelineView = cleanUi.timelineView;
        try { window.localStorage.setItem(TIMELINE_VIEW_STORAGE_KEY, cleanUi.timelineView); } catch { /* ignore */ }
      }
      if (typeof cleanUi.showSystemEvents === 'boolean') {
        timelinePatch.showSystemEvents = cleanUi.showSystemEvents;
        try { window.localStorage.setItem(SHOW_SYSTEM_EVENTS_STORAGE_KEY, String(cleanUi.showSystemEvents)); } catch { /* ignore */ }
      }
      if (cleanUi.eventOverlap) {
        applyEventOverlap(cleanUi.eventOverlap);
        timelinePatch.eventOverlap = cleanUi.eventOverlap;
      }
      if (Object.keys(timelinePatch).length > 0) {
        window.dispatchEvent(new CustomEvent<TimelinePrefsPatch>(TIMELINE_PREFS_REMOTE_EVENT, { detail: timelinePatch }));
      }
      try {
        if (cleanUi.selectedLogoId) window.localStorage.setItem(ctx.SELECTED_LOGO_STORAGE_KEY, cleanUi.selectedLogoId);
        window.localStorage.setItem(ctx.CAPSULE_PREFS_STORAGE_KEY, JSON.stringify(nextCaps));
      } catch { /* ignore */ }
    }
  }

  if (typeof remote.dailyCommitmentDays === 'number') {
    const nextDaily = remote.dailyCommitmentDays;
    const nextDailyDone = Boolean(remote.dailyCommitmentDoneToday);
    ctx.setStreaks((prev) => {
      if (Date.now() < ctx.localWriteLockUntilRef.current) return prev;
      if (prev.dailyCommitmentDays === nextDaily && prev.dailyCommitmentDoneToday === nextDailyDone) return prev;
      // Water streak fields are no longer written; keep whatever is stored.
      return { ...prev, dailyCommitmentDays: nextDaily, dailyCommitmentDoneToday: nextDailyDone };
    });
  }

  if (typeof remote.cupsLogged === 'number') {
    const remoteTz = remote.lifeProfile?.currentTimeZone || ctx.activeTimeZone || DEFAULT_TZ;
    const labels = getLast7DayLabels(remoteTz);
    const todayIso = getDateIsoInTimeZone(remoteTz);
    const cups = {
      dateKey: remote.hydrationDateKey,
      targetCups: remote.targetCups,
      cupsLogged: remote.cupsLogged,
      weeklyCounts: remote.hydrationWeeklyCounts,
      slotOpIds: remote.hydrationSlotOpIds,
      removedOpIds: remote.hydrationRemovedOpIds,
      updatedAtMs: remote.hydrationUpdatedAtMs ?? 0,
    };

    ctx.setHydrationHistory((prev) => {
      const next = applyRemoteHydration(prev, cups, todayIso, labels);
      if (next !== prev) ctx.hydrationHistoryRef.current = next;
      return next;
    });
  }
}

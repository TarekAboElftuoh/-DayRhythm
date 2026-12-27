import type React from 'react';
import { sanitizePhoneBattery } from '../firebase/fieldSanitizers';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import { RHYTHM_FIELD_GROUPS } from '../utils/appHelpers/misc';
import { isMobileDevice } from '../services/platform';
import { migrateAppState } from '../utils/schemaMigration';
import { sanitizeRhythmPayload, sanitizeTravelState } from './sanitizers';
import { applyRemoteAlertsAndSettings, type ApplyRemoteCtx } from './applyRemoteAlertsAndSettings';
import { applyRemoteListsAndHydration, type ApplyRemoteListsCtx } from './applyRemoteLists';
import { applyRemoteAccountExtras } from './applyRemoteAccountExtras';
import { keepPendingEdits } from './settingsOutbox';
import { takeLocalOnlyOnce } from '../utils/localOnlyPrefs';
import { mergeSyncedPomodoro } from '../utils/waveOneSyncFields';
import { toPlainRecord } from './syncBoundaryGuards';
import type {
  CreativeActivityItem,
  DynamicHabit,
  MedicationItem,
  MemoryItem,
  PeriodicRitualStatus,
  PhoneBatteryTelemetry,
  PomodoroState,
  TravelState,
} from '../types/dayrhythm';

export interface ApplyRemoteFullCtx extends ApplyRemoteCtx, ApplyRemoteListsCtx {
  lastFirestoreUpdatedAtRef: React.MutableRefObject<number>;
  LAST_FIRESTORE_UPDATED_AT_KEY: string;
  TRAVEL_STATE_STORAGE_KEY: string;
  completedOverridesRef: React.MutableRefObject<Record<string, boolean>>;
  fastingOverrideRef: React.MutableRefObject<'auto' | 'fasting' | 'normal'>;
  includeBiweeklyPcCleanupRef: React.MutableRefObject<boolean>;
  travelStateRef: React.MutableRefObject<TravelState>;
  pomodoroRef: React.MutableRefObject<PomodoroState>;
  periodicRitualsRef: React.MutableRefObject<PeriodicRitualStatus[]>;
  lastServerFieldsRef: React.MutableRefObject<Record<string, string>>;
  lastSpircFullStateRef: React.MutableRefObject<Record<string, unknown>>;
  setCompletedOverrides: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setFastingOverride: (value?: 'auto' | 'fasting' | 'normal', dateKey?: string) => void;
  setIncludeBiweeklyPcCleanup: React.Dispatch<React.SetStateAction<boolean>>;
  setTravelState: React.Dispatch<React.SetStateAction<TravelState>>;
  setPomodoro: React.Dispatch<React.SetStateAction<PomodoroState>>;
  setPeriodicRituals: React.Dispatch<React.SetStateAction<PeriodicRitualStatus[]>>;
  setPhoneBattery: React.Dispatch<React.SetStateAction<PhoneBatteryTelemetry | null>>;
}

/** True when a snapshot carries a timestamp not newer than the last applied one (Spirc or Firestore). */
export function isStaleRemoteTs(remoteTs: unknown, lastAppliedMs: number): boolean {
  return typeof remoteTs === 'number' && remoteTs > 0 && lastAppliedMs > 0 && remoteTs <= lastAppliedMs;
}

/**
 * Firestore is cold-start / offline catch-up only. Before first hydration every snapshot applies;
 * afterwards only a snapshot strictly newer than the last applied state (Spirc or Firestore) may apply,
 * so a slow snapshot can never roll back live Spirc state.
 */
export function shouldApplyFirestoreSnapshot(
  remoteTs: unknown,
  lastAppliedMs: number,
  hasHydrated: boolean
): boolean {
  if (!hasHydrated) return true;
  if (typeof remoteTs !== 'number' || remoteTs <= 0) return false;
  return remoteTs > lastAppliedMs;
}

export function applyRemotePayload(
  incoming: SyncedRhythmPayload & {
    medications?: MedicationItem[];
    creativeActivities?: CreativeActivityItem[];
    habits?: DynamicHabit[];
    memories?: MemoryItem[];
  },
  ctx: ApplyRemoteFullCtx
): void {
  // Memories, activities and the fasting choice are merged with what this device has not synced yet.
  const remote = keepPendingEdits(ctx.accountUid, takeLocalOnlyOnce(incoming));
  const migratedRemote: SyncedRhythmPayload = { ...remote, ...migrateAppState(remote) };
  const remoteTs = (remote as { updatedAtMs?: number }).updatedAtMs;
  if (typeof remoteTs === 'number' && remoteTs > ctx.lastFirestoreUpdatedAtRef.current) {
    ctx.lastFirestoreUpdatedAtRef.current = remoteTs;
    try { localStorage.setItem(ctx.LAST_FIRESTORE_UPDATED_AT_KEY, String(remoteTs)); } catch { /* ignore */ }
  }

  applyRemoteAlertsAndSettings(remote, migratedRemote, ctx);
  applyRemoteListsAndHydration(remote, ctx);

  applyRemoteAccountExtras(remote, ctx);
  if (remote.fastingOverride || remote.fastingOverrideDateKey) {
    ctx.setFastingOverride(remote.fastingOverride, remote.fastingOverrideDateKey);
  }
  if (typeof remote.includeBiweeklyPcCleanup === 'boolean' && remote.includeBiweeklyPcCleanup !== ctx.includeBiweeklyPcCleanupRef.current) {
    ctx.includeBiweeklyPcCleanupRef.current = remote.includeBiweeklyPcCleanup;
    ctx.setIncludeBiweeklyPcCleanup(remote.includeBiweeklyPcCleanup);
  }
  if (remote.travelState && Date.now() >= ctx.localWriteLockUntilRef.current) {
    const cleanRemoteTravel = sanitizeTravelState(remote.travelState);
    if ((cleanRemoteTravel.updatedAt ?? 0) >= (ctx.travelStateRef.current.updatedAt ?? 0) && JSON.stringify(cleanRemoteTravel) !== JSON.stringify(ctx.travelStateRef.current)) {
      ctx.travelStateRef.current = cleanRemoteTravel;
      ctx.setTravelState(cleanRemoteTravel);
      try { localStorage.setItem(ctx.TRAVEL_STATE_STORAGE_KEY, JSON.stringify(cleanRemoteTravel)); } catch { /* ignore */ }
    }
  }
  const pomodoro = mergeSyncedPomodoro(ctx.pomodoroRef.current, remote.pomodoro);
  if (pomodoro) {
    ctx.pomodoroRef.current = pomodoro;
    ctx.setPomodoro(pomodoro);
  }
  if (Array.isArray(remote.periodicRituals) && JSON.stringify(remote.periodicRituals) !== JSON.stringify(ctx.periodicRitualsRef.current)) {
    ctx.periodicRitualsRef.current = remote.periodicRituals;
    ctx.setPeriodicRituals(remote.periodicRituals);
  }
  if (!isMobileDevice() && remote.phoneBattery) {
    const rawUpdatedAtMs = (remote.phoneBattery as { updatedAtMs?: unknown }).updatedAtMs;
    const hasExplicitTs = typeof rawUpdatedAtMs === 'number' && Number.isFinite(rawUpdatedAtMs) && rawUpdatedAtMs > 0;
    const incomingBat = sanitizePhoneBattery(remote.phoneBattery);
    if (incomingBat) {
      ctx.setPhoneBattery((prev) => {
        if (prev && (!hasExplicitTs || incomingBat.updatedAtMs <= prev.updatedAtMs)) return prev;
        if (
          prev &&
          prev.levelPct === incomingBat.levelPct &&
          prev.charging === incomingBat.charging &&
          prev.chargeLimitPct === incomingBat.chargeLimitPct &&
          prev.chargeTimeRemainingMin === incomingBat.chargeTimeRemainingMin
        ) {
          return prev;
        }
        return incomingBat;
      });
      ctx.setBatteryGuard((prev) => ({
        ...prev,
        levelPct: incomingBat.levelPct,
        cableConnected: incomingBat.charging,
        pcAlertActive: incomingBat.charging && incomingBat.levelPct >= incomingBat.chargeLimitPct && prev.bypassChargingLimitPct === null,
        autoSilencedByDisconnect: !incomingBat.charging && prev.cableConnected,
      }));
    }
  }

  try {
    const incomingObj = toPlainRecord(remote);
    const sanitizedRemote = sanitizeRhythmPayload(remote);
    const sanitizedObj = toPlainRecord(sanitizedRemote);
    const nextFields = { ...ctx.lastServerFieldsRef.current };
    for (const group of RHYTHM_FIELD_GROUPS) {
      for (const key of group) {
        if (incomingObj[key] !== undefined) {
          nextFields[key] = JSON.stringify(sanitizedObj[key] ?? null);
        }
      }
    }
    ctx.lastServerFieldsRef.current = nextFields;
    ctx.lastSpircFullStateRef.current = { ...ctx.lastSpircFullStateRef.current, ...incomingObj };
  } catch { /* ignore */ }
}

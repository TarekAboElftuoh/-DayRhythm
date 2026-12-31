import type React from 'react';
import { keyDate } from '../utils/completedStore';
import { sanitizeDynamicHabit } from '../firebase/habitSanitizers';
import { sanitizeMedicationItem } from '../firebase/medSanitizers';
import { sanitizeMemoryItem } from '../firebase/memoriesRepo';
import { mergeRemoteDay } from '../engines/hydration/hydrationRemoteDays';
import { parseEntityId } from '../services/spirc/codec';
import { addDeletedHabitIds, clearDeletedHabitIds, loadDeletedHabitIds, loadHabitsUpdatedAt } from '../utils/deletedHabits';
import { hasUnseenHabit, mergeHabit } from '../utils/habitMerge';
import { announceMergedHabits } from './applyRemoteHabits';
import { MAX_TOMBSTONES, evaluateEntityUpsert, finitePositiveMs, shouldApplyEntityDelete } from '../utils/entityTombstones';
import { mergeSyncedPomodoro } from '../utils/waveOneSyncFields';
import { loadDeletedMedicationIds, loadMedicationsUpdatedAt, MEDS_DELETED_IDS_STORAGE_KEY, MEDS_STORAGE_KEY } from '../hooks/useMedications';
import { hasUnseenDoses } from '../hooks/medications/doseMerge';
import { announceMergedMeds, mergeKeepingLocal } from './applyRemoteMeds';
import { sanitizeTravelState } from './sanitizers';
import { TASK_SIGNAL_ID, applyRemoteDayTask } from '../components/dashboard/dayTaskBus';
import type { ApplyRemoteFullCtx } from './applyRemote';
import type { MemoryItem, TravelState } from '../types/dayrhythm';

/** Lightweight per-entity reducer ctx: a slice of the full-apply ctx plus two escape hatches. */
export type EntityDeltaCtx = Pick<
  ApplyRemoteFullCtx,
  | 'habitsRef' | 'medicationsRef' | 'memoriesRef' | 'hydrationHistoryRef' | 'completedOverridesRef'
  | 'pomodoroRef' | 'travelStateRef' | 'localWriteLockUntilRef'
  | 'lastSpircFullStateRef' | 'lastServerFieldsRef'
  | 'setHabits' | 'setMedications' | 'setMemories' | 'setHydrationHistory' | 'setCompletedOverrides'
  | 'setTravelState' | 'setPomodoro' | 'activeTimeZone'
  | 'HABITS_STORAGE_KEY' | 'MEMORIES_STORAGE_KEY' | 'TRAVEL_STATE_STORAGE_KEY'
> & {
  /** Single-field settings patch (`setting:<key>`), routed through the existing full applier. */
  applySetting: (patch: Record<string, unknown>) => void;
  /** Calendar refresh signal (`setting:calendar_sync_signal`). */
  onWorkspaceSignal: (signal: Record<string, unknown>) => void;
};

export function upsertById<T>(list: readonly T[], item: T, idOf: (t: T) => string): T[] {
  const id = idOf(item);
  const i = list.findIndex((x) => idOf(x) === id);
  if (i < 0) return [...list, item];
  const next = list.slice();
  next[i] = item;
  return next;
}

export function removeById<T>(list: readonly T[], id: string, idOf: (t: T) => string): T[] {
  return list.filter((x) => idOf(x) !== id);
}

function store(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

/** Keeps the next state_v3 merge-push and the Firestore echo guard from reverting a delta we just applied. */
function recordFull(ctx: EntityDeltaCtx, fields: Record<string, unknown>, serverFields: string[] = Object.keys(fields)): void {
  ctx.lastSpircFullStateRef.current = { ...ctx.lastSpircFullStateRef.current, ...fields };
  const known = { ...ctx.lastServerFieldsRef.current };
  for (const k of serverFields) known[k] = JSON.stringify(fields[k] ?? null);
  ctx.lastServerFieldsRef.current = known;
}

/** Applies one v2 entity frame. Returns false when the entity id/kind is not handled here. */
export function applyEntityDelta(
  entityId: string,
  payload: Record<string, unknown>,
  deleted: boolean,
  ctx: EntityDeltaCtx,
  timestampMs?: number
): boolean {
  const parsed = parseEntityId(entityId);
  if (!parsed) return false;
  const { name, id } = parsed;
  const frameTs = finitePositiveMs(payload.updatedAtMs) ?? finitePositiveMs(timestampMs);

  switch (name) {
    case 'habit': {
      if (deleted) {
        if (!shouldApplyEntityDelete('habit', id, frameTs)) return true;
        addDeletedHabitIds([id]);
      } else {
        const verdict = evaluateEntityUpsert('habit', id, frameTs, loadDeletedHabitIds());
        if (verdict === 'blocked') return true;
        if (verdict === 'resurrect') clearDeletedHabitIds([id]);
      }
      const current = ctx.habitsRef.current.find((h) => h.id === id);
      const incoming = deleted ? undefined : sanitizeDynamicHabit({ ...payload, id });
      const localAt = loadHabitsUpdatedAt();
      const stale = frameTs !== undefined && frameTs < localAt;
      const both = Boolean(incoming && current && localAt > 0);
      const merged = incoming && (both && current
        ? mergeHabit(stale ? current : incoming, stale ? incoming : current)
        : sanitizeDynamicHabit({ ...payload, id }, current));
      const next = merged
        ? upsertById(ctx.habitsRef.current, merged, (h) => h.id)
        : removeById(ctx.habitsRef.current, id, (h) => h.id);
      ctx.habitsRef.current = next;
      ctx.setHabits(next);
      store(ctx.HABITS_STORAGE_KEY, next);
      if (both && merged && hasUnseenHabit(merged, incoming)) announceMergedHabits(frameTs ?? 0);
      recordFull(ctx, { habits: next });
      return true;
    }
    case 'med': {
      const deletedMeds = loadDeletedMedicationIds();
      if (deleted) {
        if (!shouldApplyEntityDelete('med', id, frameTs)) return true;
        store(MEDS_DELETED_IDS_STORAGE_KEY, Array.from(new Set([...deletedMeds, id])).slice(-MAX_TOMBSTONES));
      } else {
        const verdict = evaluateEntityUpsert('med', id, frameTs, deletedMeds);
        if (verdict === 'blocked') return true;
        if (verdict === 'resurrect' && deletedMeds.includes(id)) {
          store(MEDS_DELETED_IDS_STORAGE_KEY, deletedMeds.filter((mid) => mid !== id));
        }
      }
      // The copy edited last owns the item. Between equal ones, a frame older than this list may only add dose logs.
      const localAt = loadMedicationsUpdatedAt();
      const current = ctx.medicationsRef.current.find((m) => m.id === id);
      const incoming = deleted ? undefined : sanitizeMedicationItem({ ...payload, id });
      let merged = incoming && sanitizeMedicationItem(incoming, current);
      const both = Boolean(incoming && current && localAt > 0);
      const lead = (incoming?.editedAtMs ?? 0) - (current?.editedAtMs ?? 0);
      if (both && incoming && current) {
        const [base, other] = lead < 0 || (lead === 0 && (frameTs ?? localAt) < localAt) ? [current, incoming] : [incoming, current];
        merged = mergeKeepingLocal(base, other, current, ctx.activeTimeZone);
      }
      const next = merged
        ? upsertById(ctx.medicationsRef.current, merged, (m) => m.id)
        : removeById(ctx.medicationsRef.current, id, (m) => m.id);
      ctx.medicationsRef.current = next;
      ctx.setMedications(next);
      store(MEDS_STORAGE_KEY, next);
      if (both && merged && incoming && (lead < 0 || hasUnseenDoses(merged, incoming))) announceMergedMeds(frameTs ?? 0);
      recordFull(ctx, { medications: next });
      return true;
    }
    case 'memory': {
      if (deleted) {
        if (!shouldApplyEntityDelete('memory', id, frameTs)) return true;
      } else if (evaluateEntityUpsert('memory', id, frameTs) === 'blocked') {
        return true;
      }
      const next = deleted
        ? removeById(ctx.memoriesRef.current, id, (m) => m.id)
        : upsertById(ctx.memoriesRef.current, sanitizeMemoryItem({ id, ...(payload as Partial<MemoryItem>) }), (m) => m.id);
      ctx.memoriesRef.current = next;
      ctx.setMemories(next);
      store(ctx.MEMORIES_STORAGE_KEY, next);
      recordFull(ctx, { memories: next });
      return true;
    }
    case 'water': {
      if (deleted) return true;
      const dateKey = id;
      const prevHistory = ctx.hydrationHistoryRef.current;
      const idx = prevHistory.findIndex((d) => d.dateKey === dateKey);
      if (idx < 0) return true; // only days present in the local 7-day window
      const cur = prevHistory[idx];
      // Cups only: this device's plan owns the target.
      const nextDay = mergeRemoteDay(cur, {
        cupsLogged: Number(payload.cupsLogged) || 0,
        slotOpIds: payload.slotOpIds as string[] | undefined,
        removedOpIds: payload.removedOpIds as string[] | undefined,
        updatedAtMs: Number(payload.hydrationUpdatedAtMs ?? payload.updatedAtMs) || 0,
      });
      if (nextDay === cur) return true;
      const next = prevHistory.map((d, i) => (i === idx ? nextDay : d));
      ctx.hydrationHistoryRef.current = next;
      ctx.setHydrationHistory(next);
      recordFull(
        ctx,
        {
          hydrationDateKey: dateKey,
          cupsLogged: nextDay.cupsLogged,
          targetCups: nextDay.targetCups,
          hydrationSlotOpIds: nextDay.slotOpIds,
          hydrationRemovedOpIds: nextDay.removedOpIds,
          hydrationUpdatedAtMs: nextDay.hydrationUpdatedAtMs,
        },
        []
      );
      return true;
    }
    case 'completion': {
      if (!keyDate(id)) return true; // id is `YYYY-MM-DD:blockId`
      const next = { ...ctx.completedOverridesRef.current };
      if (deleted) delete next[id];
      else next[id] = payload.done !== false;
      ctx.completedOverridesRef.current = next;
      ctx.setCompletedOverrides(next);
      recordFull(ctx, { completedOverrides: next });
      return true;
    }
    case 'timer': {
      if (deleted) return true;
      const incoming = mergeSyncedPomodoro(ctx.pomodoroRef.current, payload);
      if (!incoming) return true;
      ctx.pomodoroRef.current = incoming;
      ctx.setPomodoro(incoming);
      recordFull(ctx, { pomodoro: incoming });
      return true;
    }
    case 'travel': {
      if (deleted || Date.now() < ctx.localWriteLockUntilRef.current) return true;
      const clean: TravelState = sanitizeTravelState(payload as Partial<TravelState>);
      const cur = ctx.travelStateRef.current;
      if ((clean.updatedAt ?? 0) < (cur.updatedAt ?? 0) || JSON.stringify(clean) === JSON.stringify(cur)) return true;
      ctx.travelStateRef.current = clean;
      ctx.setTravelState(clean);
      store(ctx.TRAVEL_STATE_STORAGE_KEY, clean);
      recordFull(ctx, { travelState: clean });
      return true;
    }
    case 'task': {
      // Acknowledge retired Google Tasks signals without applying them as DayTasks.
      if (id === TASK_SIGNAL_ID) return true;
      return timestampMs !== undefined
        ? applyRemoteDayTask(id, payload, deleted, timestampMs)
        : applyRemoteDayTask(id, payload, deleted);
    }
    case 'setting': {
      if (id === 'calendar_sync_signal') {
        ctx.onWorkspaceSignal({ scope: 'calendar', ...payload });
        return true;
      }
      if (deleted || !id) return true;
      ctx.applySetting({ [id]: payload.value });
      return true;
    }
    default:
      return false;
  }
}

export type ApplyEntityDeltaRef = React.MutableRefObject<
  (entityId: string, payload: Record<string, unknown>, deleted: boolean, timestampMs?: number) => boolean
>;

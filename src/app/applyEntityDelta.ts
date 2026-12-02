import type React from 'react';
import {
  sanitizeDynamicHabit,
  sanitizeMedicationItem,
  sanitizeMemoryItem,
} from '../firebase';
import { mergeHydrationTodaySlots } from '../services/cloudStateService';
import { parseEntityId } from '../services/spirc/codec';
import { loadDeletedMedicationIds, MEDS_DELETED_IDS_STORAGE_KEY, MEDS_STORAGE_KEY } from '../hooks/useMedications';
import { sanitizeTravelState } from './sanitizers';
import type { ApplyRemoteFullCtx } from './applyRemote';
import type { PomodoroState, TravelState } from '../types/dayrhythm';

/** Lightweight per-entity reducer ctx: a slice of the full-apply ctx plus two escape hatches. */
export type EntityDeltaCtx = Pick<
  ApplyRemoteFullCtx,
  | 'habitsRef' | 'medicationsRef' | 'memoriesRef' | 'hydrationHistoryRef' | 'completedOverridesRef'
  | 'pomodoroRef' | 'travelStateRef' | 'localWriteLockUntilRef'
  | 'lastSpircFullStateRef' | 'lastServerFieldsRef'
  | 'setHabits' | 'setMedications' | 'setMemories' | 'setHydrationHistory' | 'setCompletedOverrides'
  | 'setTravelState' | 'setPomodoro'
  | 'HABITS_STORAGE_KEY' | 'MEMORIES_STORAGE_KEY' | 'TRAVEL_STATE_STORAGE_KEY'
> & {
  /** Single-field settings patch (`setting:<key>`), routed through the existing full applier. */
  applySetting: (patch: Record<string, unknown>) => void;
  /** tasks / calendar refresh signal (`task:*`, `setting:calendar_sync_signal`). */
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
  ctx: EntityDeltaCtx
): boolean {
  const parsed = parseEntityId(entityId);
  if (!parsed) return false;
  const { name, id } = parsed;

  switch (name) {
    case 'habit': {
      const next = deleted
        ? removeById(ctx.habitsRef.current, id, (h) => h.id)
        : upsertById(ctx.habitsRef.current, sanitizeDynamicHabit(payload as never), (h) => h.id);
      ctx.habitsRef.current = next;
      ctx.setHabits(next);
      store(ctx.HABITS_STORAGE_KEY, next);
      recordFull(ctx, { habits: next });
      return true;
    }
    case 'med': {
      const next = deleted
        ? removeById(ctx.medicationsRef.current, id, (m) => m.id)
        : upsertById(ctx.medicationsRef.current, sanitizeMedicationItem(payload as never), (m) => m.id);
      if (deleted) {
        store(MEDS_DELETED_IDS_STORAGE_KEY, Array.from(new Set([...loadDeletedMedicationIds(), id])).slice(-100));
      }
      ctx.medicationsRef.current = next;
      ctx.setMedications(next);
      store(MEDS_STORAGE_KEY, next);
      recordFull(ctx, { medications: next });
      return true;
    }
    case 'memory': {
      const next = deleted
        ? removeById(ctx.memoriesRef.current, id, (m) => m.id)
        : upsertById(ctx.memoriesRef.current, sanitizeMemoryItem(payload as never), (m) => m.id);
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
      const target = Number(payload.targetCups) || cur.targetCups;
      const merged = mergeHydrationTodaySlots(
        {
          dateKey,
          targetCups: cur.targetCups,
          cupsLogged: cur.cupsLogged,
          slotOpIds: cur.slotOpIds || cur.slots.map((f, i) => (f ? `loc_s${i}` : '')),
          removedOpIds: cur.removedOpIds,
          updatedAtMs: cur.hydrationUpdatedAtMs ?? 0,
        },
        {
          dateKey,
          targetCups: target,
          cupsLogged: Number(payload.cupsLogged) || 0,
          slotOpIds: payload.slotOpIds as string[] | undefined,
          removedOpIds: payload.removedOpIds as string[] | undefined,
          updatedAtMs: Number(payload.hydrationUpdatedAtMs ?? payload.updatedAtMs) || 0,
        }
      );
      const nextDay = {
        ...cur,
        cupsLogged: Math.min(target, merged.cupsLogged),
        targetCups: target,
        slots: merged.slots.slice(0, target),
        slotOpIds: merged.slotOpIds.slice(0, target),
        removedOpIds: merged.removedOpIds,
        hydrationUpdatedAtMs: merged.updatedAtMs,
      };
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
      const sep = id.indexOf(':');
      const blockId = sep >= 0 ? id.slice(sep + 1) : id;
      if (!blockId) return true;
      const next = { ...ctx.completedOverridesRef.current };
      if (deleted) delete next[blockId];
      else next[blockId] = payload.done !== false;
      ctx.completedOverridesRef.current = next;
      ctx.setCompletedOverrides(next);
      recordFull(ctx, { completedOverrides: next });
      return true;
    }
    case 'timer': {
      // A running local focus timer stays authoritative (matches applyRemotePayload).
      if (deleted || ctx.pomodoroRef.current.isRunning) return true;
      const incoming = payload as unknown as PomodoroState;
      if (JSON.stringify(incoming) === JSON.stringify(ctx.pomodoroRef.current)) return true;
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
      ctx.onWorkspaceSignal({ scope: 'tasks', ...payload });
      return true;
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
  (entityId: string, payload: Record<string, unknown>, deleted: boolean) => boolean
>;

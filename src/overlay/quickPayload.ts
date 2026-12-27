import type { WidgetSnapshotV1 } from '../app/widgetSnapshotBuilder';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import type {
  QuickOverlayPayload, WaveTwoQuickAction, WidgetNextDoseSummary,
} from '../types/rhythm/waveTwo';
import type { TaskPriority } from '../types/rhythm/dayTask';
import { getQuickBridge, submitQuickTask } from './quickBridge';

export interface QuickChoice<T> { value: T; label: string }
export interface QuickHealth {
  water: { count: number; goal: number } | null;
  nextDose: WidgetNextDoseSummary | null;
}

export const PRIORITY_CHOICES: ReadonlyArray<QuickChoice<TaskPriority>> = [
  { value: 'high', label: 'عالية' }, { value: 'medium', label: 'متوسطة' }, { value: 'low', label: 'منخفضة' },
];
export const DURATION_CHOICES: ReadonlyArray<QuickChoice<number>> = [
  { value: 15, label: '15 د' }, { value: 30, label: '30 د' }, { value: 60, label: '60 د' },
];

const str = (o: object, k: string): string | null => {
  const v: unknown = Reflect.get(o, k);
  return typeof v === 'string' && v ? v : null;
};
const num = (o: object, k: string): number | null => {
  const v: unknown = Reflect.get(o, k);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
const isPriority = (v: unknown): v is TaskPriority => v === 'high' || v === 'medium' || v === 'low';

function parseDose(v: unknown): WidgetNextDoseSummary | null {
  if (!v || typeof v !== 'object') return null;
  const medicationId = str(v, 'medicationId');
  const doseTime24 = str(v, 'doseTime24');
  const occurrenceKey = str(v, 'occurrenceKey');
  if (!medicationId || !doseTime24 || !occurrenceKey) return null;
  return {
    medicationId, doseTime24, occurrenceKey,
    name: str(v, 'name') ?? '',
    time12h: str(v, 'time12h') ?? doseTime24,
    earliestSafeDoseAtMs: num(v, 'earliestSafeDoseAtMs'),
    remainingDoses: num(v, 'remainingDoses') ?? 0,
    taken: Reflect.get(v, 'taken') === true,
    canUndo: Reflect.get(v, 'canUndo') === true,
  };
}

/** The 2A0 overlay payload, or null when the host does not provide (a valid) one. */
export function readOverlayPayload(): QuickOverlayPayload | null {
  try {
    const quick = getQuickBridge();
    const raw = quick?.getQuickOverlayPayload?.() ?? getAndroidBridge()?.getQuickOverlayPayload?.();
    if (!raw) return null;
    const p: unknown = JSON.parse(raw);
    if (!p || typeof p !== 'object') return null;
    const waterCount = num(p, 'waterCount');
    const waterGoal = num(p, 'waterGoal');
    if (waterCount === null || waterGoal === null) return null;
    const priority: unknown = Reflect.get(p, 'defaultPriority');
    const rawChips: unknown = Reflect.get(p, 'chips');
    const chips: QuickOverlayPayload['chips'] = (Array.isArray(rawChips) ? rawChips : []).flatMap((c: unknown) => {
      if (!c || typeof c !== 'object') return [];
      const id = str(c, 'id');
      const label = str(c, 'label');
      const value = str(c, 'value');
      const kind: unknown = Reflect.get(c, 'kind');
      if (!id || !label || !value || (kind !== 'priority' && kind !== 'duration' && kind !== 'date')) return [];
      return [{ id, label, value, kind }];
    });
    return {
      waterCount, waterGoal, chips,
      nextDose: parseDose(Reflect.get(p, 'nextDose')),
      defaultPriority: isPriority(priority) ? priority : 'medium',
      updatedAtMs: num(p, 'updatedAtMs') ?? 0,
    };
  } catch {
    return null;
  }
}

/** Payload chips when the host sends usable ones, else the built-in sets. */
export function chipChoices(payload: QuickOverlayPayload | null): {
  priorities: ReadonlyArray<QuickChoice<TaskPriority>>;
  durations: ReadonlyArray<QuickChoice<number>>;
} {
  const chips = payload?.chips ?? [];
  const priorities = chips.flatMap((c) =>
    c.kind === 'priority' && isPriority(c.value) ? [{ value: c.value, label: c.label }] : []);
  const durations = chips.flatMap((c) => {
    const min = Number(c.value);
    return c.kind === 'duration' && Number.isInteger(min) && min > 0 ? [{ value: min, label: c.label }] : [];
  });
  return {
    priorities: priorities.length ? priorities : PRIORITY_CHOICES,
    durations: durations.length ? durations : DURATION_CHOICES,
  };
}

/**
 * A snapshot built without hydration data carries the 0-of-8 placeholder, so that exact
 * pair is treated as unknown rather than shown as the user's real count.
 */
export function resolveQuickHealth(
  payload: QuickOverlayPayload | null, snapshot: WidgetSnapshotV1 | null,
): QuickHealth {
  if (payload) {
    return { water: { count: payload.waterCount, goal: payload.waterGoal }, nextDose: payload.nextDose };
  }
  const h = snapshot?.hydration;
  return {
    water: h && !(h.count === 0 && h.goal === 8) ? { count: h.count, goal: h.goal } : null,
    nextDose: parseDose(snapshot?.nextDose),
  };
}

const newActionId = (nowMs: number) => `q_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

function enqueue(action: WaveTwoQuickAction): boolean {
  try {
    const bridge = getQuickBridge();
    if (typeof bridge?.enqueueAction !== 'function') return false;
    return bridge.enqueueAction(JSON.stringify(action)) !== false;
  } catch {
    return false;
  }
}

export interface QuickCaptureOptions {
  priority?: TaskPriority | null;
  durationMin?: number | null;
  durationMinutes?: number | null;
}

/**
 * No chips: the legacy add_task. With chips: capture_task, falling back to add_task when an
 * older host rejects it (`dropped` = the task was saved without priority and duration).
 */
export function submitQuickCapture(
  rawText: string,
  opts: QuickCaptureOptions,
  defaultPriority: TaskPriority = 'medium',
  nowMs = Date.now(),
): { ok: boolean; dropped: boolean } {
  const text = rawText.trim();
  const duration = opts.durationMin ?? opts.durationMinutes ?? null;
  if (!opts.priority && !duration) return { ok: submitQuickTask(text, nowMs).ok, dropped: false };
  if (text.length < 1 || text.length > 200) return { ok: false, dropped: false };
  const sent = enqueue({
    actionId: newActionId(nowMs), kind: 'capture_task', text, source: 'overlay', timestampMs: nowMs,
    priority: opts.priority ?? defaultPriority,
    ...(duration ? { durationMin: duration, durationMinutes: duration } : {}),
  });
  if (sent) return { ok: true, dropped: false };
  const ok = submitQuickTask(text, nowMs).ok;
  return { ok, dropped: ok };
}

export function submitQuickWater(nowMs = Date.now()): boolean {
  const actionId = newActionId(nowMs);
  return enqueue({ actionId, kind: 'water_add', source: 'overlay', cups: 1, waterOpId: actionId, timestampMs: nowMs });
}

export function submitQuickDose(dose: WidgetNextDoseSummary, undo: boolean, nowMs = Date.now()): boolean {
  const safeAt = !undo && typeof dose.earliestSafeDoseAtMs === 'number' && dose.earliestSafeDoseAtMs > 0
    ? dose.earliestSafeDoseAtMs
    : undefined;
  return enqueue({
    actionId: newActionId(nowMs), kind: 'med_confirm', source: 'overlay',
    medicationId: dose.medicationId, doseTime24: dose.doseTime24, occurrenceKey: dose.occurrenceKey,
    tappedAtMs: nowMs,
    ...(safeAt !== undefined ? { earliestSafeDoseAtMs: safeAt } : {}),
    ...(undo ? { undo: true } : {}), timestampMs: nowMs,
  });
}

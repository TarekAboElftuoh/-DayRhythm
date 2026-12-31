import type {
  DynamicHabit, FocusBlockRef, FocusBlockResult, FocusOutcome, FocusSession,
  HabitConsistency30Day, HabitDayOutcome, HabitPause, LifeProfile, MedicationDoseFollowUp,
  MedicationDoseLedgerEntry, MedicationItem, PomodoroState, PrayerAnchor,
} from '../types/dayrhythm';

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

function record(raw: unknown): Record<string, unknown> | undefined {
  return isRecord(raw) ? raw : undefined;
}

function text(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw : undefined;
}

function dateKey(raw: unknown): string | undefined {
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined;
}

function nonnegative(raw: unknown): number | undefined {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : undefined;
}

function mapFields<T>(raw: unknown, parse: (value: unknown, key: string) => T | undefined): Record<string, T> | undefined {
  const input = record(raw);
  if (!input) return undefined;
  const entries: [string, T][] = [];
  for (const [key, value] of Object.entries(input)) {
    if (!key.trim() || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const clean = parse(value, key);
    if (clean !== undefined) entries.push([key, clean]);
  }
  return Object.fromEntries(entries);
}

export function sanitizePrayerAnchor(raw: unknown): PrayerAnchor | null | undefined {
  if (raw === null) return null;
  const input = record(raw);
  const ref = input?.ref;
  const edge = input?.edge;
  const offsetMin = nonnegative(input?.offsetMin);
  if (ref !== 'fajr' && ref !== 'dhuhr' && ref !== 'asr' && ref !== 'maghrib' && ref !== 'isha') return;
  if ((edge === 'before' || edge === 'after') && offsetMin !== undefined) return { ref, edge, offsetMin };
}

function focusOutcome(raw: unknown): FocusOutcome | undefined {
  if (raw === 'completed' || raw === 'partial' || raw === 'abandoned') return raw;
}

function focusBlock(raw: unknown): FocusBlockRef | undefined {
  const input = record(raw);
  const blockId = text(input?.blockId);
  const day = dateKey(input?.dateKey);
  if (blockId && day) return { blockId, dateKey: day };
}

function focusSession(raw: unknown): FocusSession | null | undefined {
  if (raw === null) return null;
  const input = record(raw);
  const id = text(input?.id);
  const title = text(input?.title);
  const plannedMinutes = nonnegative(input?.plannedMinutes);
  const elapsedMinutes = nonnegative(input?.elapsedMinutes);
  const startedAtMs = nonnegative(input?.startedAtMs);
  const updatedAtMs = nonnegative(input?.updatedAtMs);
  const endsAtMs = input?.endsAtMs === null ? null : nonnegative(input?.endsAtMs);
  const phase = input?.phase;
  const block = focusBlock(input?.block);
  const outcome = focusOutcome(input?.outcome);
  if (!id || !title || !plannedMinutes || elapsedMinutes === undefined || !startedAtMs || !updatedAtMs) return;
  if (phase !== 'running' && phase !== 'paused' && phase !== 'finished') return;
  if (phase === 'paused' ? endsAtMs !== null : !endsAtMs || endsAtMs < startedAtMs) return;
  if (endsAtMs === undefined || updatedAtMs < startedAtMs) return;
  return { id, ...(block && { block }), title, plannedMinutes, elapsedMinutes, startedAtMs, updatedAtMs,
    endsAtMs, phase, ...(outcome && { outcome }) };
}

export function sanitizeSyncedPomodoro(raw: unknown): PomodoroState | undefined {
  const input = record(raw);
  const phase = input?.phase;
  const presetMinutes = input?.presetMinutes;
  const isRunning = input?.isRunning;
  const remainingSeconds = nonnegative(input?.remainingSeconds);
  const totalSeconds = nonnegative(input?.totalSeconds);
  const completedCycles = nonnegative(input?.completedCycles);
  if ((phase !== 'focus' && phase !== 'break') || (presetMinutes !== 25 && presetMinutes !== 50 && presetMinutes !== 5)) return;
  if (typeof isRunning !== 'boolean' || remainingSeconds === undefined || totalSeconds === undefined || completedCycles === undefined) return;
  const session = focusSession(input?.focusSession);
  const endsAtMs = input?.endsAtMs === null ? null : nonnegative(input?.endsAtMs);
  return { phase, presetMinutes, remainingSeconds, totalSeconds, isRunning, completedCycles,
    ...(session !== undefined ? { focusSession: session } : {}), ...(endsAtMs !== undefined ? { endsAtMs } : {}) };
}

/** Total order (updatedAtMs, then id) so two devices holding different sessions settle on the same one. */
function focusSessionWins(next: FocusSession, local: FocusSession): boolean {
  if (next.updatedAtMs !== local.updatedAtMs) return next.updatedAtMs > local.updatedAtMs;
  return next.id > local.id;
}

export function mergeSyncedPomodoro(current: PomodoroState, raw: unknown): PomodoroState | undefined {
  const incoming = sanitizeSyncedPomodoro(raw);
  if (!incoming) return;
  const localSession = current.focusSession;
  const nextSession = incoming.focusSession;
  if (localSession && nextSession) {
    if (!focusSessionWins(nextSession, localSession)) return;
  } else if (localSession) {
    // A cleared session has no timestamp: only a stopped local timer yields to it.
    if (nextSession === undefined || current.isRunning) return;
  } else if (current.isRunning) return;
  if (JSON.stringify(current) !== JSON.stringify(incoming)) return incoming;
}

function doseEntry(raw: unknown): MedicationDoseLedgerEntry | undefined {
  const input = record(raw);
  const day = dateKey(input?.dateKey);
  const doseKey = text(input?.doseKey);
  const takenAtMs = nonnegative(input?.takenAtMs);
  if (day && doseKey && takenAtMs) return { dateKey: day, doseKey, takenAtMs };
}

function doseFollowUp(raw: unknown): MedicationDoseFollowUp | null | undefined {
  if (raw === null) return null;
  const input = record(raw);
  const occurrenceKey = text(input?.occurrenceKey);
  const dueAtMs = nonnegative(input?.dueAtMs);
  if (occurrenceKey && dueAtMs) return { occurrenceKey, dueAtMs };
}

export function medicationSafetyFields(raw: object): Pick<MedicationItem, 'doseLedger' | 'doseStamps' | 'minimumDoseIntervalMinutes' | 'doseFollowUp'> {
  const input = record(raw);
  const doseLedger = mapFields(input?.doseLedger, doseEntry);
  const rawInterval = input?.minimumDoseIntervalMinutes;
  const interval = rawInterval === null ? null : nonnegative(rawInterval);
  const followUp = doseFollowUp(input?.doseFollowUp);
  return {
    ...(doseLedger && { doseLedger }),
    ...(input?.doseStamps !== undefined && { doseStamps: mapFields(input.doseStamps, (v) => nonnegative(v)) }),
    ...(interval || interval === null ? { minimumDoseIntervalMinutes: interval } : {}),
    ...(followUp !== undefined ? { doseFollowUp: followUp } : {}),
  };
}

function consistency(raw: unknown): HabitConsistency30Day | null | undefined {
  if (raw === null) return null;
  const input = record(raw);
  const windowEndDate = dateKey(input?.windowEndDate);
  const completedDays = nonnegative(input?.completedDays);
  const dueDays = nonnegative(input?.dueDays);
  if (windowEndDate && completedDays !== undefined && dueDays !== undefined &&
      Number.isInteger(completedDays) && Number.isInteger(dueDays) && completedDays <= dueDays && dueDays <= 30) {
    return { windowEndDate, completedDays, dueDays };
  }
}

export function habitResilienceFields(raw: object): Pick<DynamicHabit, 'dayOutcomes' | 'consistency30Day'> {
  const input = record(raw);
  const dayOutcomes = mapFields<HabitDayOutcome>(input?.dayOutcomes, (value, key) =>
    dateKey(key) && (value === 'skipped' || value === 'missed') ? value : undefined);
  const stats = consistency(input?.consistency30Day);
  return { ...(dayOutcomes && { dayOutcomes }), ...(stats !== undefined ? { consistency30Day: stats } : {}) };
}

function habitPause(raw: unknown): HabitPause | null | undefined {
  if (raw === null) return null;
  const input = record(raw);
  const kind = input?.kind === 'sick' ? 'illness' : input?.kind;
  const startDate = dateKey(input?.startDate);
  const endDate = dateKey(input?.endDate);
  if (startDate && endDate && startDate <= endDate &&
      (kind === 'travel' || kind === 'illness' || kind === 'fasting' || kind === 'rest')) return { kind, startDate, endDate };
}

function focusResult(raw: unknown, key: string): FocusBlockResult | undefined {
  if (!dateKey(key.slice(0, 10)) || key[10] !== ':' || !text(key.slice(11))) return;
  const input = record(raw);
  const sessionId = text(input?.sessionId);
  const actualMinutes = nonnegative(input?.actualMinutes);
  const outcome = focusOutcome(input?.outcome);
  const completedAtMs = nonnegative(input?.completedAtMs);
  const earlierMinutes = nonnegative(input?.earlierMinutes);
  if (sessionId && actualMinutes !== undefined && outcome && completedAtMs) {
    return { sessionId, actualMinutes, outcome, completedAtMs, ...(earlierMinutes ? { earlierMinutes } : {}) };
  }
}

export function profileWaveOneFields(raw: unknown): Pick<LifeProfile,
  'autoStartFocusBlockIds' | 'focusBlockResults' | 'habitPause'> {
  const input = record(raw);
  const ids: readonly unknown[] | undefined = Array.isArray(input?.autoStartFocusBlockIds) ? input.autoStartFocusBlockIds : undefined;
  const focusBlockResults = mapFields(input?.focusBlockResults, focusResult);
  const pause = habitPause(input?.habitPause);
  return {
    ...(ids && { autoStartFocusBlockIds: [...new Set(ids.flatMap((id) => text(id) ?? []))] }),
    ...(focusBlockResults && { focusBlockResults }),
    ...(pause !== undefined ? { habitPause: pause } : {}),
  };
}

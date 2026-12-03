import type {
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitDailyOverride,
  DynamicHabitStatus,
  HabitMagnet,
} from '../../types/dayrhythm';

export interface HabitMovePatch {
  title: string;
  status: DynamicHabitStatus;
  anchor: DynamicHabitAnchor;
  durationMin: number;
  daysOfWeek?: number[];
  skipOnFasting?: boolean;
  dailyOverrides?: Record<string, DynamicHabitDailyOverride>;
  fixedTime24?: string;
  magnet?: HabitMagnet;
}

export const snapTo5 = (min: number): number => {
  const r = Math.round(min / 5) * 5;
  return ((r % 1440) + 1440) % 1440;
};

const toTime24 = (min: number): string =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * Overrides to keep after a save. A new time saved in the form replaces today's drag;
 * drag patches carry their own `dailyOverrides`, and only the form sends `cadence`.
 */
export function overridesAfterSave(
  habit: DynamicHabit,
  patch: Partial<HabitMovePatch> & { cadence?: unknown },
  todayIso: string
): DynamicHabit['dailyOverrides'] {
  if (patch.dailyOverrides !== undefined) return patch.dailyOverrides;
  const retimed =
    'cadence' in patch &&
    (patch.anchor !== habit.anchor ||
      (patch.fixedTime24 ?? '') !== (habit.fixedTime24 ?? '') ||
      JSON.stringify(patch.magnet ?? null) !== JSON.stringify(habit.magnet ?? null));
  if (!retimed || !habit.dailyOverrides?.[todayIso]) return habit.dailyOverrides;
  const rest = { ...habit.dailyOverrides };
  delete rest[todayIso];
  return rest;
}

/** Pure patch for a habit drop. Start is snapped to 5 min; permanent pins `fixedTime24` to that exact minute. */
export function buildHabitMovePatch(
  habit: DynamicHabit,
  scope: 'today' | 'permanent',
  slot: { startMin: number; durationMin: number; suggestedAnchor: DynamicHabitAnchor },
  todayIso: string,
  nowMs: number = Date.now()
): HabitMovePatch {
  const startMin = snapTo5(slot.startMin);
  const base = {
    title: habit.title,
    status: habit.status,
    daysOfWeek: habit.daysOfWeek,
    skipOnFasting: habit.skipOnFasting,
  };
  if (scope === 'today') {
    return {
      ...base,
      anchor: habit.anchor,
      durationMin: habit.durationMin,
      dailyOverrides: {
        ...(habit.dailyOverrides ?? {}),
        [todayIso]: { startMin, durationMin: slot.durationMin, anchor: slot.suggestedAnchor, unplaced: false, updatedAtMs: nowMs },
      },
    };
  }
  const dailyOverrides = { ...(habit.dailyOverrides ?? {}) };
  delete dailyOverrides[todayIso];
  return {
    ...base,
    anchor: slot.suggestedAnchor,
    durationMin: slot.durationMin,
    dailyOverrides,
    fixedTime24: toTime24(startMin),
    magnet: undefined,
  };
}

import type {
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitDailyOverride,
  DynamicHabitStatus,
  HabitMagnet,
} from '../../types/dayrhythm';
import { clampMagnetGap } from './habitLimits';
import { keepRange } from './magnetRange';
import type { DragMode } from './resizeClamp';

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
  completedDates?: string[];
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
  const today = habit.dailyOverrides?.[todayIso];
  // A new length replaces today's resize; today's dragged start stays.
  const resized = 'cadence' in patch && patch.durationMin !== undefined && patch.durationMin !== habit.durationMin
    && today?.durationMin !== undefined;
  if (!today || (!retimed && !resized)) return habit.dailyOverrides;
  const rest = { ...habit.dailyOverrides };
  delete rest[todayIso];
  if (!retimed && !today.keepLink) {
    const { durationMin: _old, ...place } = today;
    rest[todayIso] = place;
  }
  return rest;
}

/**
 * Pure patch for a habit drop or resize; minutes are saved exactly. A resize of a linked habit keeps its link,
 * a move unlinks it (today, or for good when permanent). A moved habit loses today's "done" so it rings again.
 */
export function buildHabitMovePatch(
  habit: DynamicHabit,
  scope: 'today' | 'permanent',
  slot: { startMin: number; durationMin: number; suggestedAnchor: DynamicHabitAnchor; mode?: DragMode },
  todayIso: string,
  nowMs: number = Date.now()
): HabitMovePatch {
  const startMin = ((Math.round(slot.startMin) % 1440) + 1440) % 1440;
  // A reminder is a point: its stored duration waits for the switch back to a timed habit.
  const reminder = habit.reminderOnly === true;
  const durationMin = reminder ? habit.durationMin : slot.durationMin;
  const ov = habit.dailyOverrides?.[todayIso];
  const linkedNow = Boolean(habit.magnet) && !habit.fixedTime24 && (ov?.startMin === undefined || ov.keepLink === true);
  const keepLink = slot.mode === 'resize' && linkedNow;
  const base = {
    title: habit.title,
    status: habit.status,
    daysOfWeek: habit.daysOfWeek,
    skipOnFasting: habit.skipOnFasting,
    ...(slot.mode === 'move' && habit.completedDates.includes(todayIso)
      ? { completedDates: habit.completedDates.filter((d) => d !== todayIso) }
      : {}),
  };
  if (scope === 'today') {
    if (keepLink && (reminder || slot.durationMin === habit.durationMin)) {
      const dailyOverrides = { ...(habit.dailyOverrides ?? {}) };
      delete dailyOverrides[todayIso];
      return {
        ...base,
        anchor: habit.anchor,
        durationMin: habit.durationMin,
        dailyOverrides,
      };
    }
    return {
      ...base,
      anchor: habit.anchor,
      durationMin: habit.durationMin,
      dailyOverrides: {
        ...(habit.dailyOverrides ?? {}),
        [todayIso]: {
          startMin, ...(reminder ? {} : { durationMin: slot.durationMin }),
          anchor: keepLink ? habit.anchor : slot.suggestedAnchor,
          unplaced: false, ...(keepLink ? { keepLink: true } : {}), updatedAtMs: nowMs,
        },
      },
    };
  }
  const dailyOverrides = { ...(habit.dailyOverrides ?? {}) };
  delete dailyOverrides[todayIso];
  if (keepLink) {
    // "قبل" ends at its anchor, so the gap absorbs the new length and the start stays put.
    const magnet = habit.magnet!;
    const gap = magnet.edge === 'before' && !reminder
      ? clampMagnetGap((magnet.offsetMin ?? 0) - (durationMin - habit.durationMin))
      : magnet.offsetMin ?? 0;
    return {
      ...base,
      anchor: habit.anchor,
      durationMin,
      dailyOverrides,
      magnet: { period: magnet.period, edge: magnet.edge, ...(gap > 0 ? { offsetMin: gap } : {}),
        ...(magnet.fromAdhan ? { fromAdhan: true } : {}), ...keepRange(magnet, magnet.edge) },
    };
  }
  return {
    ...base,
    anchor: slot.suggestedAnchor,
    durationMin,
    dailyOverrides,
    fixedTime24: toTime24(startMin),
    magnet: undefined,
  };
}

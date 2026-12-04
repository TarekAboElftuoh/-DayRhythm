// Habit numeric bounds (1-minute precision) and the optional constraint fields. Type-only imports: cycle-free.
import type { HabitMagnet, HabitMagnetPeriod, SuhoorPolicy } from '../../types/rhythm/habits';

export const HABIT_DURATION_MIN = 1;
export const HABIT_DURATION_MAX = 240;
export const HABIT_DURATION_DEFAULT = 30;
export const MAGNET_GAP_MAX = 60;
const OVERLAP_LIST_MAX = 20;
const OVERLAP_ID_MAX = 64;

const clampWhole = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  return Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : fallback)));
};

/** Whole minutes, 1–240. Never snapped to a coarser grid. */
export const clampHabitDuration = (value: unknown, fallback = HABIT_DURATION_DEFAULT): number =>
  clampWhole(value, HABIT_DURATION_MIN, HABIT_DURATION_MAX, fallback);

/** Prayers and sun windows take both sides; sleep only "before", wake-up only "after". */
export const anchorSides = (period: HabitMagnetPeriod): ReadonlyArray<HabitMagnet['edge']> =>
  period === 'sleep' ? ['before'] : period === 'wake' ? ['after'] : ['before', 'after'];

/** Magnet gap in whole minutes, 0–60. */
export const clampMagnetGap = (value: unknown): number => clampWhole(value, 0, MAGNET_GAP_MAX, 0);

/** Timeline commits: a move keeps the real length; only a resize (a new value) snaps to the 5-min grid. */
export const committedDurationMin = (next: number, current: number): number =>
  next === current ? current : Math.max(5, Math.round(next / 5) * 5);

export function sanitizeAllowOverlapWith(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids = raw
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().slice(0, OVERLAP_ID_MAX))
    .filter(Boolean);
  const unique = [...new Set(ids)].slice(0, OVERLAP_LIST_MAX);
  return unique.length > 0 ? unique : undefined;
}

export const sanitizeSuhoorPolicy = (raw: unknown): SuhoorPolicy | undefined =>
  raw === 'allow' || raw === 'skip-fasting' ? raw : undefined;

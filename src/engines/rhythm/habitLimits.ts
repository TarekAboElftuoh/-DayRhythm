// Habit numeric bounds (1-minute precision) and the optional constraint fields. Type-only imports: cycle-free.
import type { HabitMagnet, HabitMagnetPeriod, SuhoorPolicy } from '../../types/rhythm/habits';

export const HABIT_DURATION_MIN = 1;
export const HABIT_DURATION_MAX = 240;
export const HABIT_DURATION_DEFAULT = 30;
export const MAGNET_GAP_MAX = 60;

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

export const sanitizeSuhoorPolicy = (raw: unknown): SuhoorPolicy | undefined =>
  raw === 'allow' || raw === 'skip-fasting' ? raw : undefined;

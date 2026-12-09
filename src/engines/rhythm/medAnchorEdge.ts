/**
 * Magnetic dynamic anchors for medication doses. Unlike habits, "before a prayer" pins to the ACTUAL
 * Adhan (not the pre-alert offset) and "after" to the end of the prayer window, so a dose never lands
 * inside the locked prayer band. Pure and read-only: prayer inputs are never mutated.
 */
import type { DailyRhythmPlan, MedAnchorRef, MedDoseAnchor, PrayerTimeItem } from '../../types/dayrhythm';
import { resolvePrayerWindows, type PrayerWindowProfile } from '../prayer/prayerWindows';

export interface MedAnchorContext {
  prayers: ReadonlyArray<Pick<PrayerTimeItem, 'id' | 'adhanMinutes' | 'isObligatory'>>;
  plan: Pick<DailyRhythmPlan, 'dayStartMin' | 'bedtimeMin' | 'weekday'>;
  profile?: PrayerWindowProfile;
}

type Edge = MedDoseAnchor['edge'];

const DAY_MIN = 1440;
const STEP = 5;
const BOTH: readonly Edge[] = ['before', 'after'];

export function allowedMedAnchorEdges(ref: MedAnchorRef): readonly Edge[] {
  if (ref === 'wake') return ['after'];
  if (ref === 'sleep') return ['before'];
  return BOTH;
}

const toGrid = (min: number): number => {
  const wrapped = ((Math.round(min / STEP) * STEP) % DAY_MIN + DAY_MIN) % DAY_MIN;
  return wrapped === 0 ? 0 : wrapped;
};

/** The minute (0..1439, 5-min grid) this anchor lands on today, or null when it cannot be resolved. */
export function resolveMedAnchorMinutes(anchor: MedDoseAnchor, ctx: MedAnchorContext): number | null {
  const { ref, edge, offsetMin } = anchor;
  if (!allowedMedAnchorEdges(ref).includes(edge) || !Number.isFinite(offsetMin)) return null;
  const { plan } = ctx;
  if (ref === 'wake') return toGrid(plan.dayStartMin + offsetMin);
  if (ref === 'sleep') return toGrid(plan.bedtimeMin - offsetMin);
  const window = resolvePrayerWindows([...ctx.prayers], ctx.profile, plan.weekday).find((w) => w.prayer.id === ref);
  if (!window) return null;
  return toGrid(edge === 'before' ? window.startMin - offsetMin : window.endMin + offsetMin);
}

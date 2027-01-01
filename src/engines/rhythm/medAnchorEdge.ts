/**
 * Magnetic dynamic anchors for medication doses. Unlike habits, "before a prayer" pins to the ACTUAL
 * Adhan (not the pre-alert offset) and "after" to the end of the prayer window, so a dose never lands
 * inside the locked prayer band. Pure and read-only: prayer inputs are never mutated.
 */
import type { DailyRhythmPlan, MedAnchorRef, MedDoseAnchor, PrayerTimeItem } from '../../types/dayrhythm';
import { prayerPreBuffer } from '../prayer/prayerGuard';
import { resolvePrayerWindows, type PrayerWindow, type PrayerWindowProfile } from '../prayer/prayerWindows';
import { wrap1440 } from './constants';
import { resolvePrayerAnchorMinutes } from './prayerAnchorResolver';

export interface MedAnchorContext {
  prayers: ReadonlyArray<Pick<PrayerTimeItem, 'id' | 'adhanMinutes' | 'isObligatory'>>;
  plan: Pick<DailyRhythmPlan, 'dayStartMin' | 'bedtimeMin' | 'weekday'>;
  /** Last night's bedtime in minutes from yesterday's midnight. Lazy: only a "before sleep" dose needs it. */
  lastNightBedAbs?: () => number | undefined;
  profile?: PrayerWindowProfile & Partial<{ adhanLeadMinutes: number }>;
}

type Edge = MedDoseAnchor['edge'];

const DAY_MIN = 1440;
const STEP = 5;
const BOTH: readonly Edge[] = ['before', 'after'];
const lastGridBefore = (min: number) => (Math.ceil(min / STEP) - 1) * STEP;
const firstSafeOffset = (buffer: number) => (Math.floor(buffer / STEP) + 1) * STEP;
const medPrayerBuffer = (ctx: MedAnchorContext) =>
  prayerPreBuffer({ adhanLeadMinutes: ctx.profile?.adhanLeadMinutes ?? 0 });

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
  return resolvePrayerAnchorMinutes(
    { ref, edge, offsetMin },
    { prayers: ctx.prayers, profile: ctx.profile, weekday: plan.weekday },
    { stepMin: STEP, boundary: 'wrap' },
  );
}

type PrayerId = PrayerTimeItem['id'];
type CollisionWindow = Readonly<Pick<PrayerWindow, 'startMin' | 'endMin'>> & {
  readonly prayer: { readonly id: PrayerId };
};
interface SleepInterval {
  readonly startMin: number;
  readonly endMin: number;
}

export function resolvePrayerCollisionSmart(
  minute: number,
  prayerWindows: readonly CollisionWindow[],
  sleepInterval?: SleepInterval,
  preBuffer = STEP,
) {
  const minutesIntoWindow = (min: number, window: CollisionWindow) =>
    wrap1440(min - (window.startMin - preBuffer));
  const locks = (min: number, window: CollisionWindow) =>
    minutesIntoWindow(min, window) < window.endMin - window.startMin + preBuffer;
  const hit = prayerWindows.find((window) => locks(minute, window));
  if (!hit) return null;

  const beforeMin = wrap1440(lastGridBefore(hit.startMin - preBuffer));
  const afterMin = wrap1440(Math.ceil(hit.endMin / STEP) * STEP);
  const distanceFromAdhan = minutesIntoWindow(minute, hit) - preBuffer;
  let chosenSide: Edge = distanceFromAdhan <= hit.endMin - hit.startMin - distanceFromAdhan ? 'before' : 'after';
  const inPrayer = (candidate: number) => prayerWindows.some((window) => locks(candidate, window));
  const asleep = (candidate: number) => sleepInterval !== undefined &&
    wrap1440(candidate - sleepInterval.startMin) < wrap1440(sleepInterval.endMin - sleepInterval.startMin);
  const nearest = chosenSide === 'before' ? beforeMin : afterMin;
  const other = chosenSide === 'before' ? afterMin : beforeMin;
  if ((inPrayer(nearest) || asleep(nearest)) && !inPrayer(other)) {
    chosenSide = chosenSide === 'before' ? 'after' : 'before';
  }
  return { resolvedMin: chosenSide === 'before' ? beforeMin : afterMin, collidedPrayer: hit.prayer.id,
    chosenSide, beforeMin, afterMin };
}

export function resolveMedPrayerCollision(minute: number, ctx: MedAnchorContext) {
  const { dayStartMin, bedtimeMin, weekday } = ctx.plan;
  return resolvePrayerCollisionSmart(
    minute, resolvePrayerWindows([...ctx.prayers], ctx.profile, weekday),
    { startMin: bedtimeMin, endMin: dayStartMin }, medPrayerBuffer(ctx),
  );
}

export function resolveScheduledMedAnchorMinutes(anchor: MedDoseAnchor, ctx: MedAnchorContext): number | null {
  const minute = resolveMedAnchorMinutes(anchor, ctx);
  if (minute === null || (anchor.ref !== 'wake' && anchor.ref !== 'sleep')) return minute;
  return resolveMedPrayerCollision(minute, ctx)?.resolvedMin ?? minute;
}

/** Which night a "before sleep" dose falls in, for bedtimes after midnight (see lateDose.ts). */
export function sleepDoseNight(anchor: MedDoseAnchor, ctx: MedAnchorContext): { nextDay?: true; lastNightMin?: number } {
  if (anchor.ref !== 'sleep') return {};
  const { bedtimeMin } = ctx.plan;
  const lastBed = ctx.lastNightBedAbs?.();
  const crosses = (bedAbs: number) => Math.round((bedAbs - anchor.offsetMin) / STEP) * STEP >= DAY_MIN;
  const tonight = bedtimeMin < DAY_MIN / 2 ? bedtimeMin + DAY_MIN : bedtimeMin;
  const lastNightMin = lastBed !== undefined && crosses(lastBed)
    ? resolveScheduledMedAnchorMinutes(anchor, { ...ctx, plan: { ...ctx.plan, bedtimeMin: lastBed - DAY_MIN } }) : null;
  return { ...(crosses(tonight) ? { nextDay: true } : {}), ...(lastNightMin !== null ? { lastNightMin } : {}) };
}

/** Encode the adjacent edge using offsets that survive dose anchor storage. */
export function medPrayerEdgeAnchor(ref: Exclude<PrayerId, 'sunrise'>, edge: Edge, ctx: MedAnchorContext): MedDoseAnchor {
  return { ref, edge, offsetMin: edge === 'before' ? firstSafeOffset(medPrayerBuffer(ctx)) : 0 };
}

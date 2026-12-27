/**
 * The universal constraint matrix: every anchor, its sides, its minute today, why it is unavailable,
 * and the intervals no habit may ever enter. Nothing here knows a city or a date: it reads the day given.
 */
import type {
  DailyRhythmPlan, HabitMagnet, HabitMagnetPeriod, HabitSunSession, HabitSunSessions, LifeProfile, PrayerTimeItem,
} from '../../types/dayrhythm';
import { absoluteBedtime } from './sleepHabitWindow';
import { prayerSpans } from '../prayer/prayerSpans';
import { isPrayerDayUsableForLinks } from '../prayer/prayerWindows';
import { visibleSunSessions } from '../sunlight/sunlightTimelineBlocks';
import { computeDailySunlightSessions, type ComputedSunlightSession } from '../sunlightEngine';
import { dayDawnMin } from './dawnGuard';
import { resolveWeekdayFromIso } from './habitAnchors';
import { anchorSides } from './habitLimits';
import { SUN_ANCHOR_SESSION, type SunAnchor } from './sunAnchors';
import { buildLockedIntervalsAndBlocks } from './timelineIntervals';
import type { LockedInterval } from './timelineTypes';

export interface MagnetDayContext {
  todayIso: string;
  weekday?: number | null;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile?: LifeProfile;
  sunSessions?: HabitSunSessions;
}

export type AnchorSide = HabitMagnet['edge'];
export { anchorSides };

export const isSunPeriod = (period: HabitMagnetPeriod): period is SunAnchor => period.startsWith('sun-');

/** Why this sun session cannot carry a habit today; null when the sun is on. */
const sunOffReasonAr = (s: HabitSunSession): string | null =>
  s.offReasonAr ?? (s.enabled === false ? 'جلسة الشمس متوقفة' : s.isCloudBlocked ? 'غيوم كثيفة في وقت الشمس' : null);

/** Marks disabled sessions so habits skip them. The anchor checks its weather separately. */
export function gateSunSessions(
  sessions: ComputedSunlightSession[],
  gate: { enabled: boolean; deferredByTravel: boolean; quietDay: boolean }
): Array<ComputedSunlightSession & { offReasonAr?: string }> {
  const visible = new Set(visibleSunSessions(sessions, gate));
  return sessions.map((s) =>
    visible.has(s)
      ? s
      : {
          ...s,
          offReasonAr: gate.deferredByTravel
            ? 'الشمس مؤجلة أثناء السفر'
            : gate.quietDay
              ? 'يوم هادئ: جلسات الشمس متوقفة'
              : 'جلسة الشمس متوقفة',
        }
  );
}

export type AnchorEdge = { min: number } | { min: null; reasonAr: string };

const none = (reasonAr: string): AnchorEdge => ({ min: null, reasonAr });

/** The minute a habit sticks to (before the gap), or why there is none today. */
export function resolveAnchorEdge(magnet: HabitMagnet, ctx: MagnetDayContext): AnchorEdge {
  const { period, edge } = magnet;
  if (!anchorSides(period).includes(edge)) return none('هذا المرسى لا يقبل هذه الجهة');
  const { plan } = ctx;
  if (period === 'wake') return { min: dayDawnMin(plan) };
  if (period === 'sleep') return { min: absoluteBedtime(plan) };
  if (!isPrayerDayUsableForLinks(ctx.prayers)) return none('مواقيت هذا اليوم غير صالحة للربط');

  if (isSunPeriod(period)) {
    const id = SUN_ANCHOR_SESSION[period];
    const defaults = () => computeDailySunlightSessions(ctx.prayers, null).find((x) => x.id === id);
    // Defaults only stand in when no sessions were given: a given list is the truth about what is off.
    let s: HabitSunSession | undefined = ctx.sunSessions ? ctx.sunSessions.find((x) => x.id === id) : defaults();
    if (!s) return none('لا توجد جلسة شمس اليوم');
    const off = sunOffReasonAr(s);
    if (off) return none(off);
    if (edge === 'after' && s.endMinutes === undefined) s = defaults();
    // A snooze pushes the session later: "after" follows it, "before" has usually already rung.
    const min = s && (edge === 'before' ? s.startMinutes - (s.snoozeMin ?? 0) : s.endMinutes);
    return typeof min === 'number' ? { min } : none('لا توجد جلسة شمس اليوم');
  }

  const weekday = ctx.weekday ?? resolveWeekdayFromIso(ctx.todayIso) ?? plan.weekday;
  const span = prayerSpans(ctx.prayers, ctx.profile, weekday).find((x) => x.id === period);
  if (!span) return none('لا يوجد وقت لهذه الصلاة اليوم');
  return { min: edge === 'before' ? span.guardFrom : span.end };
}

export const resolveMagnetEdge = (magnet: HabitMagnet, ctx: MagnetDayContext): number | null =>
  resolveAnchorEdge(magnet, ctx).min;

/** Prayer first, then sleep and naps, then Suhoor: the order a collision is reported in. */
const RANK: Partial<Record<LockedInterval['kind'], number>> = { prayer: 0, sleep: 1, nap: 2, suhoor: 3 };

/**
 * Every minute range of this calendar day a habit may never enter: prayers (with the pre-Adhan guard),
 * night sleep, naps, post-Fajr rest and Suhoor. Ranges that cross midnight are folded back into the day.
 */
export function habitHardIntervals(
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  profile: LifeProfile,
  weekday: number | undefined
): LockedInterval[] {
  const { collisionIntervals } = buildLockedIntervalsAndBlocks(prayers, plan, profile, weekday);
  const out = collisionIntervals.map((i) =>
    i.kind === 'nap' ? { ...i, labelAr: i.startMin === plan.qailulahStartMin ? 'القيلولة' : 'راحة الفجر' } : i
  );
  return out.sort((a, b) => (RANK[a.kind] ?? 9) - (RANK[b.kind] ?? 9));
}

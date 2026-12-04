import type {
  DailyRhythmPlan, DynamicHabit, DynamicHabitAnchor, HabitMagnet, HabitMagnetPeriod,
  HabitSunSessions, LifeProfile, PrayerTimeItem,
} from '../../types/dayrhythm';
import { prayerPreBuffer } from '../prayer/prayerGuard';
import { isPrayerDayUsableForLinks, resolvePrayerWindows } from '../prayer/prayerWindows';
import { computeDailySunlightSessions } from '../sunlightEngine';
import { clamp, DEFAULT_LIFE_PROFILE } from './constants';
import { clampHabitDuration } from './habitLimits';
import { resolveWeekdayFromIso } from './habitAnchors';
import { isHabitCadenceDue, parseHabitFixedMin } from './habitSchedule';
import { SUN_ANCHOR_SESSION, SUN_WINDOW_NAME_AR, type SunAnchor } from './sunAnchors';
import { buildLockedIntervalsAndBlocks, findLockedCollision } from './timelineIntervals';
import type { LockedInterval } from './timelineTypes';

export interface HabitMagnetSlot {
  startMin: number;
  endMin: number;
  /** Set when the linked time hits prayer, sleep, suhoor or a nap: the habit stays unplaced and silent. */
  blocked: LockedInterval | null;
}
export type HabitMagnetSlots = ReadonlyMap<string, HabitMagnetSlot>;

export interface MagnetDayContext {
  todayIso: string;
  weekday?: number | null;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile?: LifeProfile;
  sunSessions?: HabitSunSessions;
}

export interface ResolveMagnetSlotsInput extends MagnetDayContext {
  habits: ReadonlyArray<DynamicHabit>;
  pausedHabitIds?: ReadonlySet<string>;
}

const OUT_OF_DAY: LockedInterval = { kind: 'sleep', startMin: 0, endMin: 0, reasonAr: 'يمتد خارج حدود اليوم' };

const isSunPeriod = (period: HabitMagnetPeriod): period is SunAnchor => period.startsWith('sun-');

/** The minute the habit sticks to (before the offset); null when the period has no data today. */
export function resolveMagnetEdge(magnet: HabitMagnet, ctx: MagnetDayContext): number | null {
  const { period, edge } = magnet;
  if (!isPrayerDayUsableForLinks(ctx.prayers)) return null;
  if (isSunPeriod(period)) {
    const id = SUN_ANCHOR_SESSION[period];
    let s = ctx.sunSessions?.find((x) => x.id === id);
    if (!s || (edge === 'after' && s.endMinutes === undefined)) {
      s = computeDailySunlightSessions(ctx.prayers, null).find((x) => x.id === id);
    }
    if (!s) return null;
    // A snooze pushes the session later: "after" follows it, "before" has usually already rung.
    return edge === 'before' ? s.startMinutes - (s.snoozeMin ?? 0) : s.endMinutes ?? null;
  }
  const weekday = ctx.weekday ?? resolveWeekdayFromIso(ctx.todayIso) ?? ctx.plan.weekday;
  const w = resolvePrayerWindows(ctx.prayers, ctx.profile, weekday).find((x) => x.prayer.id === period);
  if (!w) return null;
  return edge === 'before' ? w.startMin - prayerPreBuffer(ctx.profile) : w.endMin;
}

/**
 * The single source of magnet times: alarms, timeline, Today list and Tomorrow all call this.
 * Habits on the same period and edge stack in saved order, away from the period. Completed habits
 * keep their place so the rest of the stack never jumps. A blocked habit is never moved elsewhere.
 */
export function resolveMagnetSlots(input: ResolveMagnetSlotsInput): HabitMagnetSlots {
  const out = new Map<string, HabitMagnetSlot>();
  const linked = input.habits.filter((h) => h.status === 'active' && h.magnet);
  if (linked.length === 0) return out;

  const { todayIso, prayers, plan } = input;
  const weekday = input.weekday ?? resolveWeekdayFromIso(todayIso);
  const profile = input.profile ?? DEFAULT_LIFE_PROFILE;
  const { collisionIntervals } = buildLockedIntervalsAndBlocks(prayers, plan, profile, weekday ?? undefined);
  const naps = collisionIntervals.filter((i) => i.kind === 'nap');
  const stackAt = new Map<string, number>();

  for (const habit of linked) {
    const magnet = habit.magnet!;
    const ov = habit.dailyOverrides?.[todayIso];
    if (input.pausedHabitIds?.has(habit.id) || !isHabitCadenceDue(habit, todayIso, weekday)) continue;
    if (habit.skipOnFasting && plan.isFastingToday) continue;
    if (ov?.unplaced || typeof ov?.startMin === 'number' || parseHabitFixedMin(habit) !== null) continue;
    const edge = resolveMagnetEdge(magnet, { ...input, weekday, profile });
    if (edge === null) continue;

    const dur = clampHabitDuration(habit.durationMin || 30);
    const offset = magnet.offsetMin ?? 0;
    const key = `${magnet.period}:${magnet.edge}`;
    let startMin: number;
    if (magnet.edge === 'after') {
      startMin = Math.max(edge + offset, stackAt.get(key) ?? -Infinity);
      let nap: LockedInterval | null;
      while ((nap = findLockedCollision(startMin, startMin + dur, naps))) startMin = nap.endMin;
    } else {
      startMin = Math.min(edge - offset, stackAt.get(key) ?? Infinity) - dur;
    }
    const endMin = startMin + dur;
    const blocked = startMin < 0 || endMin > 1440 ? OUT_OF_DAY : findLockedCollision(startMin, endMin, collisionIntervals);
    if (!blocked) stackAt.set(key, magnet.edge === 'after' ? endMin : startMin);
    out.set(habit.id, { startMin, endMin, blocked });
  }
  return out;
}

/** Form preview: where a draft magnet habit would land today, stacked among the saved habits. */
export function previewMagnetSlot(
  editingId: string | null,
  magnet: HabitMagnet,
  durationMin: number,
  habits: ReadonlyArray<DynamicHabit>,
  ctx: MagnetDayContext
): HabitMagnetSlot | undefined {
  const id = editingId ?? '__draft__';
  // Always due, so a weekly or planned habit still shows its time.
  const draft: DynamicHabit = { id, title: '', status: 'active', anchor: 'any-free-slot', durationMin, completedDates: [], magnet };
  const list = habits.some((h) => h.id === id) ? habits.map((h) => (h.id === id ? draft : h)) : [...habits, draft];
  return resolveMagnetSlots({ ...ctx, habits: list }).get(id);
}

const PERIOD_LABELS_AR: Record<HabitMagnetPeriod, string> = {
  fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء',
  ...SUN_WINDOW_NAME_AR,
};

export const magnetPeriodLabelAr = (period: HabitMagnetPeriod, isFriday = false): string =>
  period === 'dhuhr' && isFriday ? 'الجمعة' : PERIOD_LABELS_AR[period];

export const magnetLabelAr = (magnet: HabitMagnet, isFriday = false): string =>
  `${magnet.edge === 'before' ? 'قبل' : 'بعد'} ${magnetPeriodLabelAr(magnet.period, isFriday)}`;

const BACKUP_ANCHORS: Record<HabitMagnetPeriod, Record<HabitMagnet['edge'], DynamicHabitAnchor>> = {
  fajr: { before: 'after-wake', after: 'after-fajr' },
  dhuhr: { before: 'duha', after: 'after-dhuhr' },
  asr: { before: 'after-dhuhr', after: 'after-asr' },
  maghrib: { before: 'pre-maghrib', after: 'after-maghrib' },
  isha: { before: 'after-maghrib', after: 'after-isha' },
  'sun-morning': { before: 'after-fajr', after: 'sun-morning-end' },
  'sun-noon': { before: 'duha', after: 'sun-noon-end' },
  'sun-evening': { before: 'after-asr', after: 'sun-evening-end' },
};

/** Anchor saved beside a magnet, so app versions without magnets still place the habit sensibly. */
export const magnetBackupAnchor = (magnet: HabitMagnet): DynamicHabitAnchor => BACKUP_ANCHORS[magnet.period][magnet.edge];

/** Fixed time kept when the user detaches: on the 5-minute grid, rounded away from the period. */
export function detachTime24(magnet: HabitMagnet, startMin: number): string {
  const snapped = (magnet.edge === 'before' ? Math.floor : Math.ceil)(startMin / 5) * 5;
  const m = clamp(snapped, 0, 1435);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Habit-vs-habit priority: moved today → fixed time → linked to an anchor → general period → any free time
 * (tie → older habit). The first three have an exact time and are resolved here, once, for the list, grid,
 * alarms, reminders, Tomorrow and the form. Range links take a free gap between their anchors.
 */
import type { DynamicHabit, DynamicHabitDailyOverride } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { habitHardIntervals, resolveAnchorEdge, type MagnetDayContext } from './anchorMatrix';
import { overnightWalls, sleepHabitWindow } from './sleepHabitWindow';
import { fitAtAnchor, OUT_OF_DAY } from './anchorSpace';
import { pushPastDawnBlocks } from './dawnGuard';
import { barredHabitIntervals, findHabitClash, habitClashReasonAr, type TakenHabitSlot } from './habitOverlap';
import { resolveWeekdayFromIso } from './habitAnchors';
import { clampHabitDuration } from './habitLimits';
import { magnetGap, prayerOffsetMagnet } from './habitPrayerOffset';
import { habitPauseForPlan, isHabitPausedOrSkippedOn } from './habitPause';
import { isHabitCadenceDue, parseHabitFixedMin } from './habitSchedule';
import { isRangeMagnet, resolveRangeSlot } from './magnetRange';
import { findLockedCollision } from './timelineIntervals';
import type { LockedInterval } from './timelineTypes';

export const DRAFT_HABIT_ID = '__draft__';

/** Today's override came from a resize: the habit is still linked. */
export const keptLink = (habit: Pick<DynamicHabit, 'magnet'>, ov?: DynamicHabitDailyOverride): boolean =>
  Boolean(habit.magnet && ov?.keepLink && typeof ov.startMin === 'number');

export type PinnedTier = 'moved' | 'fixed' | 'linked';

export interface PinnedSlot {
  tier: PinnedTier;
  startMin: number;
  endMin: number;
  /** Prayer, sleep, nap, Suhoor, another habit, or no anchor today: unplaced and silent. */
  blocked: LockedInterval | null;
  afterNapAr?: string;
  occurrenceIso?: string;
}

export interface ResolvePinnedInput extends MagnetDayContext {
  habits: ReadonlyArray<DynamicHabit>;
  pausedHabitIds?: ReadonlySet<string>;
}

/** Fasting-day skip: the crescent toggle, or "skip fasting days" chosen at the Suhoor prompt. */
export const isSkippedOnFasting = (
  habit: Pick<DynamicHabit, 'skipOnFasting' | 'suhoorPolicy'>,
  plan: { isFastingToday?: boolean }
): boolean => Boolean(plan.isFastingToday && (habit.skipOnFasting || habit.suhoorPolicy === 'skip-fasting'));

/** Creation time from app-made ids; other ids count as oldest, an unsaved draft as newest. */
export function habitAgeMs(habit: Pick<DynamicHabit, 'id'>): number {
  if (habit.id === DRAFT_HABIT_ID) return Number.MAX_SAFE_INTEGER;
  const ms = parseInt(/^hab_([0-9a-z]{8,9})(?:_|$)/.exec(habit.id)?.[1] ?? '', 36);
  return ms > 1.5e12 && ms < 4e12 ? ms : 0;
}

/** Suhoor is open to a habit the user explicitly allowed into it. */
export function hardFor(habit: Pick<DynamicHabit, 'suhoorPolicy' | 'reminderOnly'>, hard: LockedInterval[]): LockedInterval[] {
  const open = habit.suhoorPolicy === 'allow' ? hard.filter((i) => i.kind !== 'suhoor') : hard;
  // A reminder is a point: it may ring on the minute a range begins, never inside it.
  return habit.reminderOnly ? open.map((i) => ({ ...i, startMin: i.startMin + 1 })) : open;
}

const noSlot = (reasonAr: string): LockedInterval => ({ kind: 'anchor_unavailable', startMin: 0, endMin: 0, reasonAr });

export function resolvePinnedSlots(input: ResolvePinnedInput): ReadonlyMap<string, PinnedSlot> {
  const out = new Map<string, PinnedSlot>();
  const { todayIso, prayers, plan, habits } = input;
  const weekday = input.weekday ?? resolveWeekdayFromIso(todayIso);
  const profile = input.profile ?? DEFAULT_LIFE_PROFILE;
  const ctx = { ...input, weekday, profile };

  const queue: Array<{ habit: DynamicHabit; tier: number; order: number; range: number }> = [];
  habits.forEach((habit, order) => {
    if (!habit.magnet && habit.anchorOffsetMin !== undefined) {
      habit = { ...habit, magnet: prayerOffsetMagnet(habit.anchor, habit.anchorOffsetMin) };
    }
    const ov = habit.dailyOverrides?.[todayIso];
    if (habit.status !== 'active' || ov?.unplaced) return;
    const moved = typeof ov?.startMin === 'number' && !keptLink(habit, ov);
    const tier = moved ? 0 : parseHabitFixedMin(habit) !== null ? 1 : habit.magnet ? 2 : -1;
    if (tier < 0 || input.pausedHabitIds?.has(habit.id)) return;
    if (!isHabitCadenceDue(habit, todayIso, weekday) || isSkippedOnFasting(habit, plan)) return;
    if (isHabitPausedOrSkippedOn(habit, todayIso, habitPauseForPlan(profile.habitPause, plan, todayIso))) return;
    queue.push({ habit, tier, order, range: tier === 2 && isRangeMagnet(habit.magnet, habit.reminderOnly) ? 1 : 0 });
  });
  if (queue.length === 0) return out;
  // A range habit comes after the single links, so those keep their minutes.
  queue.sort((a, b) => a.tier - b.tier || a.range - b.range || habitAgeMs(a.habit) - habitAgeMs(b.habit) || a.order - b.order);

  const hard = habitHardIntervals(prayers, plan, profile, weekday ?? undefined);
  let nightWalls: LockedInterval[] | undefined;
  const taken: TakenHabitSlot<DynamicHabit>[] = [];
  const stackAt = new Map<string, number>();
  const habitClash = (habit: DynamicHabit, startMin: number, endMin: number): LockedInterval | null => {
    // A reminder reserves no time, so it never clashes with a habit.
    const hit = habit.reminderOnly ? null : findHabitClash(habit, startMin, endMin, taken);
    if (!hit) return null;
    const { other, full } = hit;
    return { kind: 'habit', startMin: other.startMin, endMin: other.endMin, reasonAr: habitClashReasonAr(other.habit.title, full) };
  };

  for (const { habit, tier } of queue) {
    const ov = habit.dailyOverrides?.[todayIso];
    const dur = habit.reminderOnly ? 0 : clampHabitDuration(ov?.durationMin ?? habit.durationMin);
    const magnet = habit.magnet;
    const sleepLink = tier === 2 && (magnet?.period === 'sleep' || magnet?.untilPeriod === 'sleep');
    if (sleepLink) nightWalls ??= overnightWalls(plan, prayers, profile, weekday ?? undefined, hard);
    const prayerLink = tier === 2 && magnet && prayers.some((p) => p.isObligatory && p.id === magnet.period)
      && !isRangeMagnet(magnet, habit.reminderOnly);
    const allowed = hardFor(habit, sleepLink && nightWalls ? nightWalls : hard)
      .filter((wall) => !(prayerLink && wall.postFajrRest));
    let slot: PinnedSlot;

    if (tier < 2) {
      let startMin = ov?.startMin ?? parseHabitFixedMin(habit)!;
      // A wake-anchored fixed time keeps its slot unless it hits Suhoor, Fajr or post-Fajr sleep.
      if (tier === 1 && (ov?.anchor ?? habit.anchor) === 'after-wake') {
        const dawnPlan = habit.suhoorPolicy === 'allow' ? { ...plan, isFastingToday: false } : plan;
        startMin = pushPastDawnBlocks(startMin, dur, prayers, dawnPlan, profile);
      }
      const endMin = startMin + dur;
      slot = {
        tier: tier === 0 ? 'moved' : 'fixed',
        startMin,
        endMin,
        blocked: endMin > 1440 ? OUT_OF_DAY : findLockedCollision(startMin, endMin, allowed) ?? habitClash(habit, startMin, endMin),
      };
    } else if (isRangeMagnet(habit.magnet, habit.reminderOnly)) {
      const resized = keptLink(habit, ov);
      const resize = resized ? { durationMin: dur } : undefined;
      const span = resolveRangeSlot(habit.magnet, ctx, allowed, barredHabitIntervals(habit, taken), resize, dur);
      slot = { tier: 'linked', ...span };
    } else {
      const magnet = habit.magnet!;
      const edge = resolveAnchorEdge(magnet, ctx);
      if (edge.min === null) {
        out.set(habit.id, { tier: 'linked', startMin: 0, endMin: dur, blocked: noSlot(edge.reasonAr) });
        continue;
      }
      const key = `${magnet.period}:${magnet.edge}`;
      const edgeMin = edge.min;
      const gapMin = magnetGap(magnet, edgeMin, prayers.find(p => p.id === magnet.period)?.adhanMinutes);
      const fit = fitAtAnchor({
        edgeMin, side: magnet.edge, gapMin, durationMin: dur,
        dayEnd: sleepLink ? Math.max(1440, edgeMin) : 1440, strictEdge: Boolean(prayerLink),
        stackAt: habit.reminderOnly ? undefined : stackAt.get(key), hard: allowed,
      });
      const outside = habit.reminderOnly && !sleepLink && fit.startMin >= 1440 ? OUT_OF_DAY : null;
      slot = { tier: 'linked', ...fit, blocked: fit.blocked ?? outside ?? habitClash(habit, fit.startMin, fit.endMin) };
      if (!slot.blocked && !habit.reminderOnly) stackAt.set(key, magnet.edge === 'after' ? fit.endMin : fit.startMin);
    }

    if (sleepLink && !slot.blocked) {
      slot.occurrenceIso = sleepHabitWindow(todayIso, slot.endMin, 0, slot.endMin - slot.startMin).occurrenceIso;
    }
    if (!slot.blocked && !habit.reminderOnly) taken.push({ habit, startMin: slot.startMin, endMin: slot.endMin });
    out.set(habit.id, slot);
  }
  return out;
}

/** General period and any-free habits: the order they claim the time left over. */
export const byFlexiblePriority = <T extends Pick<DynamicHabit, 'id' | 'anchor'>>(a: T, b: T): number =>
  (a.anchor === 'any-free-slot' ? 1 : 0) - (b.anchor === 'any-free-slot' ? 1 : 0) || habitAgeMs(a) - habitAgeMs(b);

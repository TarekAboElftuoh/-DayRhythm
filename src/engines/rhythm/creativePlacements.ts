import { countCreativeSessionsInPeriod, countCreativeSessionsThisWeek } from './forecastAndAlerts';
import type {
  CreativeActivityItem, CreativeActivityPlacement, CreativeCadence, FreeTimeSlot, ResolvedHabitPlacement, ScheduleBlock,
} from '../../types/dayrhythm';
import { formatMinutes24h } from '../prayerEngine';
import type { TimedDayTask } from './dayTaskTimeline';
import { computeFreeWindows, type ComputeFreeWindowsInput } from './freeWindows';

const GRID_MIN = 5;
/** Breathing room between an activity and whatever is next to it. */
const GAP_MIN = 10;
const MIN_LEFTOVER_MIN = 20;

type Slot = NonNullable<CreativeActivityPlacement['suggestedSlot']>;

/** Free time left for creative cards: they come last, after today's tasks and habits. */
export function creativeFreeSlots(p: Pick<ComputeFreeWindowsInput, 'prayers' | 'plan' | 'profile'> & {
  occupiedBlocks: ScheduleBlock[]; timed: readonly TimedDayTask[]; habits: readonly ResolvedHabitPlacement[];
}): FreeTimeSlot[] {
  const hold = (id: string, startMin: number, durationMin: number) => ({ id, startMin, durationMin }) as ScheduleBlock;
  return computeFreeWindows({
    prayers: p.prayers, plan: p.plan, profile: p.profile,
    occupiedBlocks: [
      ...p.occupiedBlocks,
      ...p.timed.map((t) => hold(`task:${t.id}`, t.startMin, Math.max(GRID_MIN, t.durationMin ?? 0))),
      ...p.habits.flatMap((h) => (h.slot && h.slot.endMin > h.slot.startMin ? [hold(`habit:${h.habit.id}`, h.slot.startMin, h.slot.endMin - h.slot.startMin)] : [])),
    ],
  });
}

/** First slot that has not ended by `nowMin`, taken out of `remaining`. Starts are fixed, so the clock never drags one along. */
function claimSlot(remaining: FreeTimeSlot[], needed: number, nowMin: number): Slot | null {
  for (let i = 0; i < remaining.length; i++) {
    const free = remaining[i];
    for (let startMin = Math.ceil(free.startMin / GRID_MIN) * GRID_MIN; startMin + needed <= free.endMin; startMin += needed + GAP_MIN) {
      const endMin = startMin + needed;
      if (endMin <= nowMin) continue;
      const rest: FreeTimeSlot[] = [];
      for (const [from, to] of [[free.startMin, startMin - GAP_MIN], [endMin + GAP_MIN, free.endMin]]) {
        if (to - from >= MIN_LEFTOVER_MIN) rest.push({ startMin: from, endMin: to, durationMin: to - from });
      }
      remaining.splice(i, 1, ...rest);
      return { startMin, endMin, time24: formatMinutes24h(startMin) };
    }
  }
  return null;
}

/**
 * The day is planned once, without looking at the clock. Only an activity whose slot has ended is booked again,
 * after the others, so a slot (and its alarm) stays put until it is over. Earliest ended goes first.
 */
function planSlots(needs: ReadonlyMap<string, number>, freeSlots: FreeTimeSlot[], nowMin: number): Map<string, Slot> {
  const remaining = freeSlots.map((s) => ({ ...s }));
  const planned = new Map<string, Slot>();
  for (const [id, needed] of needs) {
    const slot = claimSlot(remaining, needed, -1);
    if (slot) planned.set(id, slot);
  }
  const ended = [...planned].filter(([, slot]) => slot.endMin <= nowMin).sort((a, b) => a[1].endMin - b[1].endMin);
  for (const [id] of ended) {
    const next = claimSlot(remaining, needs.get(id)!, nowMin);
    if (next) planned.set(id, next);
    else planned.delete(id);
  }
  return planned;
}

/** Slots for active creative activities in today's free time, for daily, weekly and monthly goals. */
export function computeCreativePlacements(
  activities: CreativeActivityItem[],
  freeSlots: FreeTimeSlot[],
  todayIso: string,
  nowMin: number
): CreativeActivityPlacement[] {
  // Hide temporary activities that have already passed their expiry date
  const rows = activities
    .filter((act) => !act.expiresOnDate || act.expiresOnDate >= todayIso)
    .map((activity) => {
      const cadence: CreativeCadence = activity.cadence ?? 'weekly';
      const goalInPeriod = Math.max(1, activity.goalCount ?? activity.weeklyGoalSessions ?? 3);
      const sessionsInPeriod = countCreativeSessionsInPeriod(activity.loggedDates, todayIso, cadence);
      return {
        activity,
        cadence,
        sessionsInPeriod,
        goalInPeriod,
        periodLabelAr: cadence === 'daily' ? 'اليوم' : cadence === 'monthly' ? 'هذا الشهر' : 'هذا الأسبوع',
        sessionsThisWeek: countCreativeSessionsThisWeek(activity.loggedDates, todayIso),
        doneToday: activity.loggedDates.includes(todayIso),
      };
    });
  const isOpen = (r: (typeof rows)[number]) => !r.doneToday && r.sessionsInPeriod < r.goalInPeriod;
  // One done today keeps its place in the plan, so finishing it never pulls the next one forward.
  const planned = rows.filter((r) => r.doneToday || isOpen(r));
  const slots = planSlots(new Map(planned.map((r) => [r.activity.id, Math.max(15, r.activity.sessionMinutes)])), freeSlots, nowMin);
  return rows.map((row) => ({ ...row, suggestedSlot: (isOpen(row) && slots.get(row.activity.id)) || null }));
}

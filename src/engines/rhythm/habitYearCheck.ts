/**
 * 365-day check of a timed habit (linked or fixed) for the active location. The next due day colliding with
 * prayer or sleep blocks Save; later collisions are only counted. The same guard covers the form, the grid's
 * permanent edit and assistant actions.
 */
import type { DynamicHabit, GeoLocation, LifeProfile, SunlightSettings, TravelState } from '../../types/dayrhythm';
import type { SpecialFastDecisions } from '../../utils/specialFastDecisions';
import { formatTime24To12h } from '../prayerEngine';
import { weekdayOfIso } from '../prayer/prayerWindows';
import { resolveLocationOn } from '../schedule/travelPause';
import { anchorSides } from './anchorMatrix';
import { addDaysToIso, buildDayContext } from './dayContext';
import { clampHabitDuration, MAGNET_GAP_MAX } from './habitLimits';
import { magnetLabelAr } from './habitMagnet';
import { DRAFT_HABIT_ID, isSkippedOnFasting, resolvePinnedSlots, type PinnedSlot, type ResolvePinnedInput } from './habitPriority';
import { isHabitCadenceDue, parseHabitFixedMin } from './habitSchedule';

type Day = Pick<ResolvePinnedInput, 'prayers' | 'plan' | 'sunSessions'>;

export interface YearCheckEnv {
  todayIso: string;
  timeZone: string;
  profile: LifeProfile;
  homeLocation: GeoLocation;
  travelState?: TravelState;
  sunSettings?: SunlightSettings;
  specialFastDecisions?: SpecialFastDecisions;
  /** Today as the screens see it, so today's verdict matches the dial. */
  live?: Day;
}

export interface HabitYearResult {
  nextDueIso: string | null;
  /** Set when the next due day hits prayer or sleep: Save is blocked. */
  blockedReasonAr: string | null;
  /** The next due day overlaps a higher-priority habit: saved, but unplaced that day. */
  habitClashAr: string | null;
  /** Days in the year (next due day included) that hit prayer or sleep. */
  failDays: number;
  /** Total evaluated due days in the 365-day scan. */
  dueDays: number;
  /** Count of placed days where placed duration < habit duration. */
  shrunkDays: number;
  /** Smallest placed duration in minutes across shrunk days. */
  minShrunkDuration?: number;
  blockerCounts: Record<string, number>;
  topBlockerLabel?: string;
  firstFailDate?: string;
  suhoorDays: number;
  /** Nearest setting that works on the next due day. */
  suggestion: Pick<DynamicHabit, 'magnet' | 'fixedTime24'> | null;
}

const EMPTY: HabitYearResult = {
  nextDueIso: null, blockedReasonAr: null, habitClashAr: null, blockerCounts: {}, failDays: 0, dueDays: 0, shrunkDays: 0, suhoorDays: 0, suggestion: null,
};

let env: YearCheckEnv | null = null;
/** The app registers its active location and profile once; every save path reads it. */
export const registerHabitYearEnv = (next: YearCheckEnv): void => {
  env = next;
};
export const currentHabitYearEnv = (): YearCheckEnv | null => env;

// Building a year of days is the costly part: keep it while location, profile and sun settings hold.
let cacheKey = '';
const cache = new Map<string, Day>();

const keyOf = (e: YearCheckEnv): string =>
  JSON.stringify([e.todayIso, e.homeLocation, e.travelState, e.profile, e.sunSettings, e.specialFastDecisions, e.timeZone]);

/** `key` is keyOf(e), computed once per pass. */
function dayFor(iso: string, e: YearCheckEnv, key: string): Day {
  if (iso === e.todayIso && e.live) return e.live;
  if (key !== cacheKey) {
    cache.clear();
    cacheKey = key;
  }
  let day = cache.get(iso);
  if (!day) {
    const location = resolveLocationOn(e.travelState, e.homeLocation, iso);
    day = buildDayContext({
      iso, location, timeZone: location.timeZone || e.timeZone, profile: e.profile,
      specialFastDecisions: e.specialFastDecisions, sunSettings: e.sunSettings, travelState: e.travelState,
    });
    cache.set(iso, day);
  }
  return day;
}

// Only precompute while the editor is open. A save always checks its actual due days synchronously.
export function warmHabitYear(): (() => void) | undefined {
  const e = env;
  if (!e || typeof window === 'undefined') return;
  const key = keyOf(e);
  let i = 0;
  const slice = () => {
    if (!env || key !== keyOf(env)) return;
    const stopAt = performance.now() + 6;
    do {
      dayFor(addDaysToIso(e.todayIso, i++), e, key);
    } while (i < 365 && performance.now() < stopAt);
    if (i < 365) timer = window.setTimeout(slice, 40);
  };
  let timer = window.setTimeout(slice, 200);
  return () => window.clearTimeout(timer);
}

const isHard = (slot: PinnedSlot | undefined): boolean =>
  slot?.blocked?.kind === 'prayer' || slot?.blocked?.kind === 'sleep' || slot?.blocked?.kind === 'nap';

const to24 = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function candidates(habit: DynamicHabit): Array<Pick<DynamicHabit, 'magnet' | 'fixedTime24'>> {
  const fixed = parseHabitFixedMin(habit);
  if (fixed !== null) {
    const near = Array.from({ length: 144 }, (_, i) => (i + 1) * 5).flatMap((d) => [fixed + d, fixed - d]);
    return near.filter((m) => m >= 0 && m < 1440).map((m) => ({ fixedTime24: to24(m) }));
  }
  const magnet = habit.magnet!;
  const current = magnet.offsetMin ?? 0;
  const gaps = Array.from({ length: MAGNET_GAP_MAX + 1 }, (_, g) => g).sort((a, b) => Math.abs(a - current) - Math.abs(b - current));
  const sides = [...anchorSides(magnet.period)].sort((a) => (a === magnet.edge ? -1 : 1));
  return sides.flatMap((edge) =>
    gaps.map((g) => ({ magnet: { period: magnet.period, edge, ...(g > 0 ? { offsetMin: g } : {}) } }))
  );
}

export function checkHabitYear(draft: DynamicHabit, habits: ReadonlyArray<DynamicHabit>, e: YearCheckEnv): HabitYearResult {
  if (!draft.magnet && parseHabitFixedMin(draft) === null) return EMPTY;
  // The schedule itself is judged, not today's drag or completion.
  const subject: DynamicHabit = { ...draft, status: 'active', completedDates: [], dailyOverrides: undefined };
  const listWith = (h: DynamicHabit) =>
    habits.some((x) => x.id === h.id) ? habits.map((x) => (x.id === h.id ? h : x)) : [...habits, h];
  const slotOn = (iso: string, h: DynamicHabit, day: Day) =>
    resolvePinnedSlots({
      ...day, profile: e.profile, todayIso: iso, weekday: weekdayOfIso(iso), habits: listWith(h),
    }).get(h.id);

  const out: HabitYearResult = { ...EMPTY, blockerCounts: {} };
  const list = listWith(subject);
  const key = keyOf(e);
  const targetDur = subject.reminderOnly ? 0 : clampHabitDuration(subject.durationMin);
  for (let i = 0; i < 365; i++) {
    const iso = addDaysToIso(e.todayIso, i);
    if (!isHabitCadenceDue(subject, iso, weekdayOfIso(iso) ?? null)) continue;
    const day = dayFor(iso, e, key);
    if (isSkippedOnFasting(subject, day.plan)) continue;
    const slot = resolvePinnedSlots({
      ...day, profile: e.profile, todayIso: iso, weekday: weekdayOfIso(iso), habits: list,
    }).get(subject.id);
    // No anchor that day (cloud, sun off): neither a pass nor a collision.
    if (!slot || slot.blocked?.kind === 'anchor_unavailable') continue;
    out.dueDays++;
    if (slot.blocked?.kind === 'suhoor') out.suhoorDays++;
    if (isHard(slot) && slot.blocked) {
      const wall = slot.blocked;
      const label = wall.labelAr ?? (wall.kind === 'sleep' ? 'النوم' : wall.reasonAr);
      const count = (out.blockerCounts[label] ?? 0) + 1;
      out.blockerCounts[label] = count;
      out.firstFailDate ??= iso;
      if (!out.topBlockerLabel || count > out.blockerCounts[out.topBlockerLabel]) out.topBlockerLabel = label;
      out.failDays++;
    } else if (!slot.blocked && targetDur > 0) {
      const placedDur = slot.endMin - slot.startMin;
      if (placedDur < targetDur) {
        out.shrunkDays++;
        out.minShrunkDuration = out.minShrunkDuration === undefined ? placedDur : Math.min(out.minShrunkDuration, placedDur);
      }
    }
    if (out.nextDueIso) continue;
    out.nextDueIso = iso;
    if (slot.blocked?.kind === 'habit') {
      out.habitClashAr = slot.blocked.reasonAr;
    }
    if (isHard(slot)) {
      out.blockedReasonAr = slot.blocked!.reasonAr;
      out.suggestion = candidates(subject).find((c) => {
        const next = slotOn(iso, { ...subject, ...c }, day);
        return next && !next.blocked;
      }) ?? null;
    }
  }
  return out;
}

// Normalized, so an absent field and its default never read as a change.
const timingOf = (h: DynamicHabit): string => {
  const cadence = h.cadence ?? (h.daysOfWeek?.length ? 'weekly' : 'daily');
  return JSON.stringify([
    h.status, h.magnet?.period, h.magnet?.edge, h.magnet?.offsetMin ?? 0,
    h.magnet?.untilPeriod ?? '', h.magnet?.untilOffsetMin ?? 0, h.fixedTime24 ?? '', h.durationMin, cadence,
    Boolean(h.reminderOnly),
    cadence === 'weekly' || cadence === 'biweekly' ? h.daysOfWeek ?? [] : [],
    cadence === 'monthly' ? [h.dayOfMonth, h.intervalDays, h.intervalStartIso] : 0, cadence === 'biweekly' ? h.biweeklyStartIso : '',
  ]);
};

export const isHabitTimingChanged = (a: DynamicHabit, b: DynamicHabit): boolean => timingOf(a) !== timingOf(b);

/** "بعد الظهر · 5 د" or a 12h time. */
export const suggestionLabelAr = (s: NonNullable<HabitYearResult['suggestion']>): string =>
  s.magnet ? `${magnetLabelAr(s.magnet)} · ${s.magnet.offsetMin ?? 0} د` : formatTime24To12h(s.fixedTime24!, 'ar');

/** Why this save must be refused, or null. Saves that leave the timing alone are never refused. */
export function habitSaveBlockReason(
  prev: DynamicHabit | undefined,
  next: DynamicHabit,
  habits: ReadonlyArray<DynamicHabit>,
  e: YearCheckEnv | null = env
): string | null {
  if (!e || next.status !== 'active' || (!next.magnet && !next.fixedTime24)) return null;
  if (prev && !isHabitTimingChanged(prev, next)) return null;
  const { blockedReasonAr, suggestion } = checkHabitYear(prev ? next : { ...next, id: DRAFT_HABIT_ID }, habits, e);
  if (!blockedReasonAr) return null;
  return `⛔ ${blockedReasonAr}${suggestion ? ` · أقرب وقت يعمل: ${suggestionLabelAr(suggestion)}` : ''}`;
}

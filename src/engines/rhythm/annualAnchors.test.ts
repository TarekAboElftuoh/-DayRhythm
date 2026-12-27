/**
 * A full year in four cities: no habit, of any tier, is ever placed inside a prayer or sleep.
 * The oracle is built from Adhan times, profile durations, the guard and the plan's own sleep fields,
 * not from the engine's interval builder.
 */
import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit, GeoLocation, HabitMagnet, HabitMagnetPeriod, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { getSpecialFastDay } from '../prayerEngine';
import { PRAYER_DURATION_RANGES, type PrayerDurationKey } from '../prayer/prayerWindows';
import { anchorSides } from './anchorMatrix';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { addDaysToIso, buildDayContext, type DayContext } from './dayContext';
import { resolvePinnedSlots } from './habitPriority';
import { resolveHabitsForDay } from './resolveHabits';
import { buildDayTimelineModel } from './timelineBuilder';

const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation =>
  ({ id, nameAr: id, nameEn: id, lat, lng, tzOffsetHours: 2, timeZone });
const CITIES = [
  city('sherbin', 31.1964, 31.5206, 'Africa/Cairo'),
  city('cairo', 30.0444, 31.2357, 'Africa/Cairo'),
  city('london', 51.5074, -0.1278, 'Europe/London'),
  city('berlin', 52.52, 13.405, 'Europe/Berlin'),
];

const durations = (bound: 'min' | 'max') =>
  Object.fromEntries(
    (Object.keys(PRAYER_DURATION_RANGES) as PrayerDurationKey[]).map((k) => [k, PRAYER_DURATION_RANGES[k][bound]])
  ) as unknown as NonNullable<LifeProfile['prayerDurations']>;
const profileFor = (bound: 'min' | 'max'): LifeProfile => ({
  ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [1, 4], prayerDurations: durations(bound),
});

const YEAR = Array.from({ length: 365 }, (_, i) => addDaysToIso('2027-01-01', i));
const PERIODS: HabitMagnetPeriod[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'sun-morning', 'sun-noon', 'sun-evening', 'wake', 'sleep'];
const SIDES: HabitMagnet[] = PERIODS.flatMap((period) => anchorSides(period).map((edge) => ({ period, edge })));

const habit = (id: string, extra: Partial<DynamicHabit>): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'any-free-slot', durationMin: 10, completedDates: [], ...extra,
});

type Range = [number, number];

function forbidden(prayers: PrayerTimeItem[], plan: DailyRhythmPlan, profile: LifeProfile, weekday: number): Range[] {
  const out: Range[] = [];
  const guard = Math.max(5, profile.adhanLeadMinutes ?? 0);
  const obligatory = prayers.filter((x) => x.isObligatory);
  for (const p of obligatory) {
    const key = (p.id === 'dhuhr' && weekday === 5 ? 'jumuah' : p.id) as PrayerDurationKey;
    // A window ends at the next Adhan at the latest (that prayer's own range takes over).
    const next = Math.min(...obligatory.map((x) => x.adhanMinutes).filter((m) => m > p.adhanMinutes));
    const end = Math.min(p.adhanMinutes + profile.prayerDurations![key], next);
    for (const shift of [-1440, 0, 1440]) {
      out.push([Math.max(0, p.adhanMinutes - guard + shift), Math.min(1440, end + shift)]);
    }
    // Only this evening's Isha extends into tomorrow; tomorrow's Fajr has its own adhan below.
    if (p.id === 'isha') {
      const shift = p.adhanMinutes < 720 ? 1440 : 0;
      out.push([p.adhanMinutes + shift - guard, p.adhanMinutes + shift + profile.prayerDurations![key]]);
    }
  }
  const bed = plan.bedtimeAbsMin ?? plan.bedtimeMin;
  const dawn = plan.dayStartMin % 1440;
  const morning = Math.max(0, (plan.previousBedtimeAbsMin ?? bed) - 1440);
  if (dawn > morning) out.push([morning, dawn]);
  if (bed < 1440) out.push([bed, 1440]);
  else {
    out.push([bed, 1440 + plan.wakeMin]);
    for (const p of plan.tomorrowPrayers ?? []) {
      if (!p.isObligatory || p.id === 'isha' || p.id === 'sunrise') continue;
      const key = p.id === 'dhuhr' && weekday === 4 ? 'jumuah' : p.id;
      out.push([1440 + p.adhanMinutes - guard, 1440 + p.adhanMinutes + profile.prayerDurations![key]]);
    }
  }
  if (plan.qailulahStartMin != null && plan.qailulahDurationMin) out.push([plan.qailulahStartMin, plan.qailulahStartMin + plan.qailulahDurationMin]);
  return out;
}

function inside(start: number, end: number, ranges: Range[], plan: DailyRhythmPlan, magnet?: HabitMagnet) {
  const prayer = magnet && ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].includes(magnet.period) && !magnet.untilPeriod;
  const nap = plan.postFajrStartMin;
  const overlapsRest = !prayer && nap != null && start < nap + (plan.postFajrDurationMin ?? 0) && end > nap;
  const horizon = magnet?.period === 'sleep' ? Math.max(1440, plan.bedtimeAbsMin ?? 0) : 1440;
  return start < 0 || end > horizon || overlapsRest || ranges.some(([a, b]) => a < b && start < b && end > a);
}

const contexts = new Map<string, DayContext>();
function dayOf(location: GeoLocation, bound: 'min' | 'max', iso: string): DayContext {
  const key = `${location.id}:${bound}:${iso}`;
  let day = contexts.get(key);
  if (!day) {
    day = buildDayContext({ iso, location, timeZone: location.timeZone!, profile: profileFor(bound), sunSettings: DEFAULT_SUNLIGHT_SETTINGS });
    contexts.set(key, day);
  }
  return day;
}

const input = (day: DayContext, profile: LifeProfile, habits: DynamicHabit[]) => ({
  habits, todayIso: day.iso, weekday: day.weekday, prayers: day.prayers, plan: day.plan, profile, sunSessions: day.sunSessions,
});

describe.each(CITIES)('a full year in $id', (location) => {
  it.each(['min', 'max'] as const)('every anchor and side with %s prayer durations: 0 placements inside prayer or sleep', (bound) => {
    const profile = profileFor(bound);
    const violations: string[] = [];
    const placed = new Map<string, number>();
    const seen = { ramadan: 0, friday: 0, monThuFast: 0 };
    for (const iso of YEAR) {
      const day = dayOf(location, bound, iso);
      const ranges = forbidden(day.prayers, day.plan, profile, day.weekday);
      if (getSpecialFastDay(iso, location.timeZone!)?.id === 'ramadan') seen.ramadan++;
      if (day.weekday === 5) seen.friday++;
      if ((day.weekday === 1 || day.weekday === 4) && day.plan.isFastingToday) seen.monThuFast++;
      for (const side of SIDES) {
        for (const offsetMin of [0, 60]) {
          for (const suhoorPolicy of [undefined, 'allow'] as const) {
            const h = habit('h', { magnet: { ...side, offsetMin }, suhoorPolicy });
            const slot = resolvePinnedSlots(input(day, profile, [h])).get('h')!;
            if (slot.blocked) continue;
            const key = `${side.period}:${side.edge}`;
            placed.set(key, (placed.get(key) ?? 0) + 1);
            if (inside(slot.startMin, slot.endMin, ranges, day.plan, side)) violations.push(`${iso} ${key} +${offsetMin} ${slot.startMin}-${slot.endMin}`);
          }
        }
      }
    }
    expect(violations.slice(0, 10)).toEqual([]);
    expect(seen.ramadan).toBeGreaterThan(25);
    expect(seen.friday).toBeGreaterThan(50);
    expect(seen.monThuFast).toBeGreaterThan(50);
    // Guards against "everything blocked" passing: only sides that always collide with a prayer may be empty.
    const never = SIDES.map((s) => `${s.period}:${s.edge}`).filter((k) => !placed.get(k));
    expect(never.filter((k) => !['sun-noon:before', 'sun-evening:after'].includes(k))).toEqual([]);
  }, 120_000);

  it('moved, fixed, general and any-free habits: list and grid stay outside prayer and sleep all year', () => {
    const profile = profileFor('max');
    const habits: DynamicHabit[] = [
      ...Array.from({ length: 24 }, (_, h) => habit(`fixed${h}`, { fixedTime24: `${String(h).padStart(2, '0')}:20` })),
      ...(['after-wake', 'before-sleep', 'after-fajr', 'duha', 'after-dhuhr', 'after-asr', 'after-maghrib', 'after-isha'] as const)
        .map((anchor) => habit(anchor, { anchor })),
      habit('free1', { durationMin: 45 }),
      habit('free2', { durationMin: 1 }),
      habit('مذاكرة', { durationMin: 60 }),
      habit('تمرين', { durationMin: 30 }),
      habit('long', { anchor: 'after-maghrib', durationMin: 120 }),
      ...SIDES.map((s) => habit(`link-${s.period}-${s.edge}`, { magnet: s })),
    ];
    const violations: string[] = [];
    let placements = 0;
    for (const iso of YEAR) {
      const day = dayOf(location, 'max', iso);
      const ranges = forbidden(day.prayers, day.plan, profile, day.weekday);
      const moved = habit('moved', { dailyOverrides: { [iso]: { startMin: day.prayers.find((p) => p.id === 'asr')!.adhanMinutes } } });
      const args = input(day, profile, [...habits, moved]);
      const list = resolveHabitsForDay(args).flatMap((r) => (r.slot ? [[r.habit.id, r.slot.startMin, r.slot.endMin] as const] : []));
      const grid = buildDayTimelineModel(args).placedBlocks.filter((p) => p.kind === 'habit').map((p) => [p.sourceId, p.startMin, p.endMin] as const);
      for (const [id, start, end] of [...list, ...grid]) {
        placements++;
        if (inside(start, end, ranges, day.plan, habits.find((h) => h.id === id)?.magnet)) violations.push(`${iso} ${id} ${start}-${end}`);
      }
      expect(list.some(([id]) => id === 'moved')).toBe(false);
      // The list and the grid give every habit the same slot, all year.
      expect([...list].sort(), iso).toEqual([...grid].sort());
    }
    expect(violations.slice(0, 10)).toEqual([]);
    expect(placements).toBeGreaterThan(365 * 10);
  }, 120_000);
});

describe('extreme latitude', () => {
  it('unusable days leave prayer and sun links unplaced with a reason; nothing lands in prayer or sleep', () => {
    const tromso = city('tromso', 69.6492, 18.9553, 'Europe/Oslo');
    const profile = profileFor('max');
    const violations: string[] = [];
    let unusable = 0;
    for (const iso of YEAR.filter((_, i) => i % 5 === 0)) {
      const day = dayOf(tromso, 'max', iso);
      const ranges = forbidden(day.prayers, day.plan, profile, day.weekday);
      for (const side of SIDES) {
        const slot = resolvePinnedSlots(input(day, profile, [habit('h', { magnet: side })])).get('h')!;
        if (slot.blocked?.kind === 'anchor_unavailable') unusable++;
        if (slot.blocked) expect(slot.blocked.reasonAr).toBeTruthy();
        else if (inside(slot.startMin, slot.endMin, ranges, day.plan, side)) violations.push(`${iso} ${side.period}:${side.edge} ${slot.startMin}`);
      }
    }
    expect(violations.slice(0, 10)).toEqual([]);
    expect(unusable).toBeGreaterThan(0);
  }, 60_000);
});

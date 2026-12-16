/**
 * Option A: "تتمة النوم" is this morning's night (previous bed -> today's wake, Suhoor when fasting) and ends
 * exactly where "الاستيقاظ" starts; tonight's block is the in-bed span to midnight. Both slices equal the sleep
 * collision wall, every day of 2026-2030, for both Suhoor leads.
 */
import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, GeoLocation, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { buildGridStructure } from '../../components/timeline/timeGridLayout';
import { createDayYMapper } from '../../components/timeline/dayYMapper';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { addDaysToIso, buildDayContext } from './dayContext';
import { buildLockedIntervalsAndBlocks } from './timelineIntervals';
import { buildSystemBackgroundBlocks } from './timelineSystemBlocks';
import { isSystemBlockId, SLEEP_TAIL_BLOCK_ID } from './timelineTypes';

const TZ = 'Africa/Cairo';
const MANSOURA: GeoLocation = { id: 'mansoura', nameAr: 'المنصورة', nameEn: 'Mansoura', lat: 31.0409, lng: 31.3785, tzOffsetHours: 2, timeZone: TZ };
const profileFor = (lead: number): LifeProfile => ({ ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [1, 4], suhoorLeadMinutes: lead });
const dayOf = (iso: string, profile: LifeProfile) => buildDayContext({ iso, location: MANSOURA, timeZone: TZ, profile });

function blocksOf(prayers: PrayerTimeItem[], plan: DailyRhythmPlan, profile: LifeProfile, weekday: number) {
  const { lockedBlocks, collisionIntervals } = buildLockedIntervalsAndBlocks(prayers, plan, profile, weekday);
  lockedBlocks.push(...buildSystemBackgroundBlocks(prayers, plan, [], [], weekday, lockedBlocks, { profile }));
  const sleeps = lockedBlocks.filter((b) => b.kind === 'sleep');
  return {
    lockedBlocks, sleeps,
    walls: collisionIntervals.filter((i) => i.kind === 'sleep'),
    tail: sleeps.find((b) => b.id === SLEEP_TAIL_BLOCK_ID),
    night: sleeps.find((b) => b.id === 'locked_seasonal_sleep'),
  };
}

const spanKey = (xs: Array<{ startMin: number; endMin: number }>) => xs.map((x) => `${x.startMin}-${x.endMin}`).sort().join();

/** Last night was skipped (window < 90 min): its bed sits at/after today's wake, so no morning slice. */
const skippedNight = (plan: DailyRhythmPlan) =>
  plan.previousBedtimeAbsMin != null && plan.previousBedtimeAbsMin - 1440 >= plan.dayStartMin;

/** Every display invariant of one day, as text, so a 5-year loop reports all failures at once. */
function violations(tag: string, d: ReturnType<typeof blocksOf>, plan: DailyRhythmPlan): string[] {
  const out: string[] = [];
  if (!d.tail && !skippedNight(plan)) out.push(`${tag} no tail`);
  if (d.tail && d.tail.endMin !== plan.dayStartMin) out.push(`${tag} gap ${plan.dayStartMin - d.tail.endMin}`);
  for (const s of d.sleeps) {
    if (s.startMin < 0 || s.endMin > 1440 || s.endMin <= s.startMin || s.durationMin !== s.endMin - s.startMin) out.push(`${tag} bounds ${s.id}`);
    for (const b of d.lockedBlocks) {
      if (b.kind !== 'sleep' && !isSystemBlockId(b.id) && s.startMin < b.endMin && b.startMin < s.endMin) out.push(`${tag} ${s.id} x ${b.id}`);
    }
  }
  if (spanKey(d.sleeps) !== spanKey(d.walls)) out.push(`${tag} wall ${spanKey(d.walls)} vs ${spanKey(d.sleeps)}`);
  return out;
}

describe('sleep tail meets wake (Option A, display only)', () => {
  it.each([
    ['2026-12-16', false, false], // Tue -> Wed: normal -> normal
    ['2026-12-17', false, true], // Wed -> Thu: normal -> fasting (the reported 40/45-min gap)
    ['2026-12-18', true, false], // Thu -> Fri: fasting -> normal
    ['2027-02-20', true, true], // Ramadan: fasting -> fasting
  ])('%s: tail ends on the wake marker, tonight runs bed -> midnight', (iso, yesterdayFast, todayFast) => {
    for (const lead of [40, 45]) {
      const profile = profileFor(lead);
      const prev = dayOf(addDaysToIso(iso, -1), profile);
      const day = dayOf(iso, profile);
      expect([prev.plan.isFastingToday, day.plan.isFastingToday]).toEqual([yesterdayFast, todayFast]);
      const d = blocksOf(day.prayers, day.plan, profile, day.weekday);
      expect(violations(`${iso}@${lead}`, d, day.plan)).toEqual([]);
      expect(d.tail).toMatchObject({ startMin: 0, endMin: day.plan.dayStartMin, titleAr: 'تتمة النوم' });
      expect(d.night).toMatchObject({ startMin: day.plan.bedtimeAbsMin, endMin: 1440, titleAr: 'النوم الليلي الموسمي' });
      // Same night the app drew and alarmed yesterday.
      expect(day.plan.dayStartMin).toBe(prev.plan.wakeMin);
      const wake = d.lockedBlocks.find((b) => b.id === 'wakeup_daily') ?? d.lockedBlocks.find((b) => b.titleAr === 'الاستيقاظ والسحور');
      expect(wake?.startMin).toBe(d.tail!.endMin);
    }
  });

  it('no free gap or wrapped slice between the tail and the wake marker on the grid', () => {
    const profile = profileFor(45);
    for (const iso of ['2026-12-16', '2026-12-17', '2026-04-24', '2026-10-30']) {
      const day = dayOf(iso, profile);
      const hard = blocksOf(day.prayers, day.plan, profile, day.weekday).lockedBlocks.filter((b) => !isSystemBlockId(b.id));
      const gaps = buildGridStructure(hard, [], {}).gaps.filter((g) => g.endMin <= day.plan.dayStartMin + 5);
      expect(gaps).toEqual([]);
      const sleeps = hard.filter((b) => b.kind === 'sleep').map((b) => ({ ...b, key: b.id, data: b }));
      expect(createDayYMapper(hard).mapSlices(sleeps).map((s) => s.key).sort()).toEqual([SLEEP_TAIL_BLOCK_ID, 'locked_seasonal_sleep'].sort());
    }
  });

  it('bed after midnight: the tail starts at that bed and tonight is not drawn on today', () => {
    const day = dayOf('2026-06-22', profileFor(45));
    const plan = { ...day.plan, previousBedtimeAbsMin: 1440 + 30, bedtimeAbsMin: 1440 + 50, bedtimeMin: 50 };
    const d = blocksOf(day.prayers, plan, profileFor(45), day.weekday);
    expect(d.tail).toMatchObject({ startMin: 30, endMin: plan.dayStartMin });
    expect(d.night).toBeUndefined();
    expect(violations('late', d, plan)).toEqual([]);
  });

  it('plan without solved-night fields falls back to tonight-as-yesterday, still never past the wake', () => {
    const day = dayOf('2026-12-17', profileFor(40));
    const plan = { ...day.plan, bedtimeAbsMin: undefined, previousBedtimeAbsMin: undefined, todaySuhoorStartMin: undefined };
    const d = blocksOf(day.prayers, plan, profileFor(40), day.weekday);
    expect(d.tail).toMatchObject({ startMin: 0 });
    expect(d.tail!.endMin).toBeLessThanOrEqual(plan.dayStartMin);
    expect(d.night).toMatchObject({ startMin: plan.bedtimeMin, endMin: 1440 });
  });

  it('Mansoura 2026-2030, leads 40 and 45: gap 0, no overlap, wall parity, same night as yesterday', () => {
    const seen: Record<string, number> = {};
    const bad: string[] = [];
    for (const lead of [40, 45]) {
      const profile = profileFor(lead);
      let prev = dayOf('2025-12-31', profile);
      for (let iso = '2026-01-01'; iso <= '2030-12-31'; iso = addDaysToIso(iso, 1)) {
        const day = dayOf(iso, profile);
        const d = blocksOf(day.prayers, day.plan, profile, day.weekday);
        bad.push(...violations(`${iso}@${lead}`, d, day.plan));
        // Against today's own re-solve of last night, until the solver continuity fix.
        if (!skippedNight(day.plan) && d.tail?.startMin !== Math.max(0, day.plan.previousBedtimeAbsMin! - 1440)) {
          bad.push(`${iso}@${lead} tail start`);
        }
        if (day.plan.dayStartMin !== prev.plan.wakeMin) bad.push(`${iso}@${lead} not yesterday's alarm`);
        const k = `${prev.plan.isFastingToday ? 'F' : 'N'}${day.plan.isFastingToday ? 'F' : 'N'}`;
        seen[k] = (seen[k] ?? 0) + 1;
        prev = day;
      }
    }
    expect(bad).toEqual([]);
    expect(Object.values(seen).reduce((a, b) => a + b, 0)).toBe(2 * 1826);
    // All four transitions really happen (guards a vacuous pass).
    for (const k of ['NN', 'NF', 'FN', 'FF']) expect(seen[k]).toBeGreaterThan(100);
  }, 120_000);
});

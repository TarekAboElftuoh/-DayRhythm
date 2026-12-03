import { describe, it, expect } from 'vitest';
import { buildMedLockedIntervals, findLockedAt, resolveDragTarget } from './medLockedAnchors';
import { buildMedDayContext } from '../../engines/rhythm/medDayContext';
import { absoluteValue, clampSnap } from '../ui/scrub/scrubMath';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';

// Dhuhr at 12:00 with a 20-min window → locked [11:55, 12:20).
const prayers = [
  { id: 'dhuhr', nameAr: 'الظهر', adhanMinutes: 720, isObligatory: true },
] as unknown as PrayerTimeItem[];

// Sleep 23:00 → 05:00 (crosses midnight).
const plan = { bedtimeMin: 1380, wakeMin: 300 } as unknown as DailyRhythmPlan;

const profile = {
  adhanLeadMinutes: 0,
  prayerDurations: { fajr: 40, dhuhr: 20, asr: 20, maghrib: 20, isha: 20, jumuah: 50 },
} as unknown as LifeProfile;

const block = (startMin: number, durationMin: number, extra: Partial<ScheduleBlock> = {}): ScheduleBlock =>
  ({ id: `b-${startMin}`, startMin, durationMin, categoryAr: 'مذاكرة', emojiPair: '📚', deleted: false, ...extra }) as unknown as ScheduleBlock;

const lockedAt = (min: number, blocks: ScheduleBlock[] = []) =>
  findLockedAt(min, buildMedLockedIntervals(prayers, plan, profile, blocks));

describe('medication hard blocks', () => {
  it('blocks a dose inside an obligatory prayer window', () => {
    expect(lockedAt(725)?.labelAr).toContain('الظهر');
    expect(lockedAt(740)).toBeNull(); // first free minute after silence
  });

  it('blocks a dose inside night sleep on both sides of midnight', () => {
    expect(lockedAt(1400)?.labelAr).toContain('النوم');
    expect(lockedAt(120)?.labelAr).toContain('النوم');
    expect(lockedAt(300)).toBeNull(); // wake time is free
  });

  it('blocks a dose inside an event flagged isHardBlock', () => {
    const critical = block(600, 60, { categoryAr: 'عملية جراحية', isHardBlock: true });
    expect(lockedAt(630, [critical])?.labelAr).toBe('عملية جراحية');
    expect(lockedAt(660, [critical])).toBeNull();
  });

  it('splits an isHardBlock event that crosses midnight', () => {
    const late = block(1350, 120, { isHardBlock: true }); // 22:30 → 00:30
    const intervals = buildMedLockedIntervals(prayers, { bedtimeMin: 0, wakeMin: 0 } as unknown as DailyRhythmPlan, profile, [late]);
    expect(findLockedAt(1430, intervals)).not.toBeNull();
    expect(findLockedAt(15, intervals)).not.toBeNull();
    expect(findLockedAt(45, intervals)).toBeNull();
  });

  it('allows a dose over a regular study event', () => {
    expect(lockedAt(630, [block(600, 60)])).toBeNull();
  });

  it('allows a dose over a travel event', () => {
    const travel = block(840, 120, { categoryAr: 'سفر', travelGroup: 'travel' as ScheduleBlock['travelGroup'] });
    expect(lockedAt(900, [travel])).toBeNull();
  });

  it('ignores deleted or all-day isHardBlock events', () => {
    expect(lockedAt(630, [block(600, 60, { isHardBlock: true, deleted: true })])).toBeNull();
    expect(lockedAt(630, [block(600, 60, { isHardBlock: true, isAllDay: true })])).toBeNull();
  });

  it('keeps prayer and sleep locks unchanged when no blocks are passed', () => {
    expect(buildMedLockedIntervals(prayers, plan, profile)).toEqual(buildMedLockedIntervals(prayers, plan, profile, []));
  });
});

describe('ScrubTrack resolve wiring (resolveDragTarget)', () => {
  const locked = buildMedLockedIntervals(prayers, plan, profile);
  // Same composition ScrubTrack.emit uses: clampSnap(resolve(prev, next), min, max, step).
  const resolve = (prev: number, next: number) => resolveDragTarget(prev, next, locked);

  it('never lands inside a locked window for any prev/next pair', () => {
    for (let prev = 0; prev <= 1435; prev += 5) {
      if (findLockedAt(prev, locked)) continue;
      for (let next = 0; next <= 1435; next += 5) {
        const r = clampSnap(resolve(prev, next), 0, 1435, 5);
        expect(findLockedAt(r, locked)).toBeNull();
      }
    }
  });

  it('incremental 1:1 drag into the prayer window stops at the free edge', () => {
    let v = 700;
    const seen = new Set<number>();
    for (let x = 700; x <= 800; x += 5) {
      v = clampSnap(resolve(v, absoluteValue(x / 1440, 0, 1435, 5, 1440)), 0, 1435, 5);
      seen.add(v);
      expect(findLockedAt(v, locked)).toBeNull();
    }
    expect(seen.has(710)).toBe(true); // last free step before the 5-min guard
    expect(seen.has(715)).toBe(false);
  });
});

describe('fasting shift targets stay out of locked prayer windows', () => {
  const fastPrayers = [
    { id: 'fajr', nameAr: 'الفجر', adhanMinutes: 270, isObligatory: true },
    { id: 'maghrib', nameAr: 'المغرب', adhanMinutes: 1080, isObligatory: true },
    { id: 'isha', nameAr: 'العشاء', adhanMinutes: 1170, isObligatory: true },
  ] as unknown as PrayerTimeItem[];
  const fastPlan = { bedtimeMin: 1380, wakeMin: 180, dayStartMin: 180, todaySuhoorStartMin: 180, isFastingToday: true } as unknown as DailyRhythmPlan;

  it.each([0, 3, 5, 10, 20, 30])('adhan lead %i, any Maghrib duration', (adhanLeadMinutes) => {
    for (const maghrib of [20, 25, 30]) {
      const p = { ...profile, adhanLeadMinutes, prayerDurations: { ...profile.prayerDurations, maghrib } } as LifeProfile;
      const locked = buildMedLockedIntervals(fastPrayers, fastPlan, p);
      const ctx = buildMedDayContext({ dateIso: '2026-11-28', prayers: fastPrayers, plan: fastPlan, profile: p });
      expect(findLockedAt(ctx.suhoorMin, locked)).toBeNull();
      expect(findLockedAt(ctx.iftarMin, locked)).toBeNull();
      expect(ctx.suhoorMin).toBeGreaterThanOrEqual(180);
    }
  });
});

import { describe, it, expect } from 'vitest';
import type { DynamicHabit, GeoLocation, LifeProfile, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { checkProposedSlotConstraints } from '../../services/geminiSanitizer/guardConstraints';
import { buildDayTimelineModel, computeFreeWindows, computeSeasonalSleepPlan, DEFAULT_LIFE_PROFILE } from '../lifeRhythmEngine';
import { computeDailyRhythmPlan } from './dailyPlan';
import { resolveHabitAlarmMin } from './habitSchedule';
import { buildTomorrowTimeline } from './tomorrowTimeline';

const prayer = (id: PrayerTimeItem['id'], adhanMinutes: number): PrayerTimeItem =>
  ({ id, nameAr: id, nameEn: id, emojiPair: '🕌', adhanMinutes, alarmMinutes: adhanMinutes, isObligatory: id !== 'sunrise' });
// Summer: Fajr 04:08, sunrise 05:50, Isha 21:35
const prayers = [prayer('fajr', 248), prayer('sunrise', 350), prayer('dhuhr', 775), prayer('asr', 990), prayer('maghrib', 1200), prayer('isha', 1295)];
const FAJR = 248;
const profile = (lead: number): LifeProfile => ({ ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [], suhoorLeadMinutes: lead });

it('uses the Maghrib–Fajr water window during a fasting pause and keeps the regular fasting flag', () => {
  const todayIso = '2026-06-15';
  const habitPause: LifeProfile['habitPause'] = { kind: 'fasting', startDate: todayIso, endDate: todayIso };
  const options = { todayIso, todayWeekday: 1, tomorrowWeekday: 2, timeZone: 'Africa/Cairo' };
  const active = computeDailyRhythmPlan({ ...profile(60), habitPause }, prayers, options);
  expect(active.habitPause).toEqual(habitPause);
  expect(active.isFastingToday).toBe(false);
  expect(active.hydrationSlots.length).toBeGreaterThan(0);
  expect(active.hydrationSlots.every((slot) => slot.timeMinutes < FAJR || slot.timeMinutes >= 1200)).toBe(true);
  const expired = computeDailyRhythmPlan({ ...profile(60), habitPause }, prayers, { ...options, todayIso: '2026-06-16' });
  expect(expired.habitPause).toBeUndefined();
  expect(active.hydrationSlots).not.toEqual(expired.hydrationSlots);
});

const planFor = (lead: number, today: boolean, tomorrow: boolean) =>
  computeDailyRhythmPlan(profile(lead), prayers, {
    todayWeekday: 0,
    tomorrowWeekday: 1,
    isRamadanToday: today,
    isRamadanTomorrow: tomorrow,
    specialFastTodayAr: today ? 'شهر رمضان' : null,
    specialFastTomorrowAr: tomorrow ? 'شهر رمضان' : null,
  });

const solve = (lead: number, ramadan: boolean) =>
  computeSeasonalSleepPlan({
    fajrMin: FAJR, sunriseMin: 350, dhuhrMin: 775, asrMin: 990, maghribMin: 1200, ishaMin: 1295,
    isFasting: ramadan, isRamadan: ramadan, suhoorLeadMinutes: lead,
    targetSleepMin: DEFAULT_LIFE_PROFILE.sleepTargetMinutes,
  });

const habit = (patch: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id: 'h', title: 'ورد', status: 'active', anchor: 'after-wake', durationMin: 15, completedDates: [], ...patch,
});

const model = (lead: number, today: boolean, tomorrow: boolean, habits: DynamicHabit[] = [], blocks: ScheduleBlock[] = []) => {
  const plan = planFor(lead, today, tomorrow);
  return { plan, model: buildDayTimelineModel({ prayers, plan, profile: profile(lead), habits, blocks, todayIso: '2026-06-07', weekday: 0, timeZone: 'Africa/Cairo' }) };
};

describe.each([75, 90])('custom Suhoor lead of %i minutes', (lead) => {
  it('drives wake, Suhoor ribbon, free windows and Suhoor water for Today', () => {
    const { plan, model: m } = model(lead, true, true);
    expect(plan.todaySuhoorStartMin).toBe(FAJR - lead);
    expect(plan.dayStartMin).toBe(FAJR - lead);
    const ribbons = m.lockedBlocks.filter((b) => b.kind === 'suhoor' || b.id === 'wakeup_daily');
    expect(ribbons).toHaveLength(1);
    expect(ribbons[0]).toMatchObject({ titleAr: 'الاستيقاظ والسحور', startMin: FAJR - lead, endMin: FAJR });
    expect(m.freeWindows.every((w) => w.startMin >= FAJR)).toBe(true);
    const water = plan.hydrationSlots.filter((s) => s.windowAr === 'السحور');
    expect(water[0]).toMatchObject({ cupIndex: 1, kind: 'wake_electrolyte' });
    for (const slot of water) {
      expect(slot.timeMinutes).toBeGreaterThanOrEqual(FAJR - lead + 5);
      expect(slot.timeMinutes).toBeLessThanOrEqual(FAJR - 10);
    }
  });
});

describe('Today uses today, tomorrow uses tomorrow', () => {
  it('Ramadan first night: Taraweeh bedtime, tomorrow Suhoor, no Suhoor or recovery sleep today', () => {
    const plan = planFor(90, false, true);
    expect(plan.bedtimeMin).toBe(solve(90, true).bedtimeMin);
    expect(plan.bedtimeMin).toBe(1295 + 90);
    expect(plan.suhoorStartMin).toBe(FAJR - 90);
    expect(plan.todaySuhoorStartMin).toBeNull();
    expect(plan.dayStartMin).toBe(FAJR - 15);
    expect(plan.qailulahDurationMin).toBe(solve(90, false).postDhuhrNapDurationMin);
    const { model: m } = model(90, false, true);
    expect(m.lockedBlocks.some((b) => b.kind === 'suhoor')).toBe(false);
    expect(m.wakeMin).toBe(FAJR - 15);
  });

  it('day after the last short night: the make-up nap and post-Fajr sleep stay on the same day', () => {
    const plan = planFor(75, true, false);
    const morning = solve(75, true);
    expect(morning.postDhuhrNapDurationMin).toBe(0); // 270m core floor: one core block, no separate nap
    expect(plan.qailulahDurationMin).toBe(morning.postDhuhrNapDurationMin);
    expect(plan.qailulahStartMin).toBe(morning.postDhuhrNapStartMin);
    expect(plan.postFajrDurationMin).toBe(morning.postFajrDurationMin);
    expect(plan.suhoorStartMin).toBeNull();
    expect(plan.todaySuhoorStartMin).toBe(FAJR - 75);
    const windows = computeFreeWindows({ prayers, plan, profile: profile(75) });
    expect(windows.some((w) => w.startMin < FAJR && w.endMin > FAJR - 75)).toBe(false);
  });

  it('Tomorrow timeline folds tomorrow wake into one ribbon at its own Fajr minus the lead', () => {
    const location: GeoLocation = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: 'Africa/Cairo' };
    const t = buildTomorrowTimeline({ tomorrowIso: '2026-12-04', location, timeZone: 'Africa/Cairo', profile: { ...profile(90), fastingDays: [5] } });
    const fajr = t.prayers.find((p) => p.id === 'fajr')!.adhanMinutes;
    const ribbons = t.model.lockedBlocks.filter((b) => b.kind === 'suhoor' || b.id === 'wakeup_daily');
    expect(ribbons).toHaveLength(1);
    expect(ribbons[0]).toMatchObject({ titleAr: 'الاستيقاظ والسحور', startMin: fajr - 90 });
    expect(t.model.wakeMin).toBe(fajr - 90);
  });

  it("drops a user wake block that duplicates the unified ribbon", () => {
    const wake: ScheduleBlock = {
      id: 'w', categoryAr: 'الاستيقاظ', emojiPair: '⏰', startMin: FAJR - 90, durationMin: 10, source: 'offline',
      minDurationMin: 10, isAnchor: false, travelGroup: 'C_PORTABLE', canShiftEvening: false, completed: false, deleted: false,
    };
    const { model: m } = model(90, true, true, [], [wake]);
    expect([...m.placedBlocks, ...m.unplacedBlocks]).toHaveLength(0);
    expect(m.lockedBlocks.find((b) => b.kind === 'suhoor')?.titleAr).toBe('الاستيقاظ والسحور');
  });
});

describe('wake-anchored habit guard', () => {
  const clearOfDawn = (start: number, plan: ReturnType<typeof planFor>) => {
    expect(start).toBeGreaterThanOrEqual(FAJR);
    const pfEnd = plan.postFajrStartMin! + plan.postFajrDurationMin!;
    expect(start + 15 <= plan.postFajrStartMin! || start >= pfEnd).toBe(true);
  };

  it('pushes past Suhoor, Fajr and post-Fajr sleep, for both the timeline and the alarm', () => {
    for (const patch of [{}, { fixedTime24: '03:00' }]) {
      const { plan, model: m } = model(90, true, true, [habit(patch)]);
      const placed = m.placedBlocks.find((b) => b.habitId === 'h')!;
      clearOfDawn(placed.startMin, plan);
      expect(resolveHabitAlarmMin(habit(patch), '2026-06-07', prayers, plan, profile(90))).toBe(placed.startMin);
    }
  });

  it('keeps a usual time that is clear of those blocks', () => {
    const { plan } = model(90, true, true);
    expect(resolveHabitAlarmMin(habit({ fixedTime24: '12:00' }), '2026-06-07', prayers, plan, profile(90))).toBe(720);
  });
});

describe('wrap-around guard', () => {
  const check = (startMin: number, plan = planFor(90, false, true)) =>
    checkProposedSlotConstraints({ title: 'مكالمة', startMin, durationMin: 10, prayers, plan, profile: profile(90), remainingWindows: [], deepWorkRanges: [] });

  it("ends this morning's sleep at today's wake, not tomorrow's earlier Suhoor wake", () => {
    // Today wakes 03:53, tomorrow 02:38: 03:00 is still this morning's sleep.
    expect(check(180)?.kind).toBe('sleep');
  });

  it('blocks both sides of midnight when bedtime precedes it', () => {
    const plan = planFor(90, false, false);
    expect(plan.bedtimeMin).toBeGreaterThan(plan.wakeMin);
    expect(check(1435, plan)?.kind).toBe('sleep');
    expect(check(5, plan)?.kind).toBe('sleep');
  });

  it('keeps the wrap when bedtime falls after midnight', () => {
    const late = { ...planFor(90, false, false), bedtimeMin: 30, wakeMin: 200, dayStartMin: 233 };
    expect(check(210, late)?.kind).toBe('sleep');
    expect(check(600, late)?.kind).not.toBe('sleep');
  });

  it("guards today's Suhoor window by today's lead", () => {
    expect(check(FAJR - 80, planFor(90, true, false))?.kind).toBe('suhoor');
  });
});

import { describe, expect, it } from 'vitest';
import type { GeoLocation, HydrationScheduleSlot } from '../../types/dayrhythm';
import { calculateEgyptianPrayerTimes } from '../prayerEngine';
import { resolvePrayerWindows } from '../prayer/prayerWindows';
import { computeScientificHydration, DEFAULT_LIFE_PROFILE } from '../rhythm/constants';
import { addDaysToIso } from '../rhythm/dayContext';
import { buildDailyHydrationSchedule } from '../rhythm/dailyHydration';
import { computeDailyRhythmPlan } from '../rhythm/dailyPlan';
import { hydrationRules } from './hydrationRules';
import type { PrayerBlockedWindow } from './prayerAwareScheduler';

const normal = { isFastingToday: false, activeTargetCups: 9, fajr: 330, maghrib: 1080, bedtimeMin: 1320 };
const prayer = (prayerId: PrayerBlockedWindow['prayerId'], adhan: number, duration: number): PrayerBlockedWindow => ({
  prayerId, startMin: (adhan + 1437) % 1440, endMin: (adhan + duration) % 1440,
});
const fast = {
  ...normal, isFastingToday: true, fajr: 270, wakeMin: 225,
  prayerBlockedWindows: [prayer('fajr', 270, 40), prayer('maghrib', 1080, 20), prayer('isha', 1150, 20)],
};
const minutes = (slots: HydrationScheduleSlot[]) => slots.map((slot) => slot.timeMinutes);

describe('fasting post-Iftar buffer', () => {
  it('keeps post-Iftar cups 30 minutes before Isha when room exists', () => {
    const { slots } = buildDailyHydrationSchedule({ ...fast, activeTargetCups: 6, bedtimeMin: 1400 });
    const isha = 1150;
    const between = slots.filter((s) => !s.silent && s.timeMinutes > 1080 && s.timeMinutes < isha);
    for (const s of between) expect(isha - s.timeMinutes).toBeGreaterThanOrEqual(30);
  });
});

describe('normal hydration curve', () => {
  it.each([5, 10, 15, 20])('places waking hydration after %i minutes, still before Fajr', (delay) => {
    const { slots } = buildDailyHydrationSchedule({
      ...normal, wakeMin: 300, prayerBlockedWindows: [prayer('fajr', 330, 40)],
      sleepWindows: delay === 5 ? [] : [{ startMin: 305, endMin: 300 + delay - 1 }],
    });
    expect(slots[0]).toMatchObject({ cupIndex: 1, kind: 'wake_electrolyte', timeMinutes: 300 + delay });
    expect(slots[0].timeMinutes).toBeLessThan(normal.fajr);
  });

  it('distributes regular cups across all four phases with the front-loaded weights', () => {
    const { slots } = buildDailyHydrationSchedule({ ...normal, wakeMin: 300, bedtimeMin: 1410, activeTargetCups: 16 });
    const phases = [420, 660, 960, 1261];
    const shares = phases.map((end, i) => slots.filter((s) =>
      s.timeMinutes >= (phases[i - 1] ?? 300) && s.timeMinutes < end,
    ).length);
    // 16 cups want 5/5/4/2, but Phase 1 holds only 4 at the 30-minute comfort gap: its spare moves to Phase 2.
    expect(shares).toEqual([4, 6, 4, 2]);
    expect(slots[0].timeMinutes).toBeLessThan(phases[0]);
  });

  it('skips a 45-minute Qailulah dry zone and its 90-minute sleep window', () => {
    const window = { startMin: 720, endMin: 809 };
    const { slots } = buildDailyHydrationSchedule({ ...normal, wakeMin: 300, activeTargetCups: 26, sleepWindows: [window] });
    expect(slots).toHaveLength(26);
    expect(minutes(slots).filter((minute) => minute >= 675 && minute <= 809)).toEqual([]);
    const rules = hydrationRules([], [window], normal.maghrib);
    expect(rules.steps(670, 810).map((step) => step.minute)).toEqual([670, 810]);
  });

  it('prefers 30 minutes before a prayer and admits the penalized steps when needed', () => {
    const blocked = [prayer('dhuhr', 1035, 20)];
    const rules = hydrationRules(blocked, [], normal.maghrib);
    expect(rules.steps(1005, 1035).map((step) => step.penalty)).toEqual([0, 25, 25, 50, 100, 100]);
    const room = buildDailyHydrationSchedule({ ...normal, prayerBlockedWindows: blocked });
    expect(minutes(room.slots.slice(1)).filter((minute) => minute > 1005 && minute < 1035)).toEqual([]);
    const tight = buildDailyHydrationSchedule({
      ...normal, activeTargetCups: 2, wakeMin: 1000, bedtimeMin: 1180, prayerBlockedWindows: blocked,
    });
    expect(minutes(tight.slots)).toEqual([1005, 1030]);
  });

  it('moves the cutoff from 150 to 120 minutes but never spaces 250 ml under 25 minutes', () => {
    const input = { ...normal, wakeMin: 1000, bedtimeMin: 1195 };
    expect(minutes(buildDailyHydrationSchedule({ ...input, activeTargetCups: 3 }).slots)).toEqual([1005, 1040, 1070]);
    const capped = buildDailyHydrationSchedule({ ...input, activeTargetCups: 4 });
    expect(minutes(capped.slots)).toEqual([1005, 1040, 1065]);
    expect(capped.capDeficitCups).toBe(1);
  });
});

describe('fasting hydration curve', () => {
  it('gives Suhoor a quarter and spreads one evening window evenly across Isha', () => {
    const { slots } = buildDailyHydrationSchedule({ ...fast, wakeMin: 150, bedtimeMin: 25, activeTargetCups: 13 });
    expect(minutes(slots)).toEqual([155, 195, 225, 255, 1080, 1115, 1145, 1185, 1215, 1245, 1275, 1305, 1335]);
    expect(slots[4]).toMatchObject({ timeMinutes: 1080, windowAr: 'عند الإفطار', silent: true });
  });

  it('uses the 120-minute cutoff when feasible and relaxes it to 90 minutes only for capacity', () => {
    const input = { ...fast, bedtimeMin: 1300 };
    const ideal = buildDailyHydrationSchedule({ ...input, activeTargetCups: 5 });
    expect(ideal.slots.at(-1)?.timeMinutes).toBeLessThanOrEqual(1180);
    const relaxed = buildDailyHydrationSchedule({ ...input, activeTargetCups: 7 });
    expect(relaxed.capDeficitCups).toBe(0);
    expect(relaxed.slots.at(-1)?.timeMinutes).toBeGreaterThan(1180);
    expect(relaxed.slots.at(-1)?.timeMinutes).toBeLessThanOrEqual(1210);
    // The 60-minute last resort fits an 8th cup; spacing never drops below the floor gap.
    const lastResort = buildDailyHydrationSchedule({ ...input, activeTargetCups: 8 });
    expect(lastResort.capDeficitCups).toBe(0);
    expect(lastResort.slots.at(-1)?.timeMinutes).toBe(1235);
  });

  it('caps a compressed evening at its maximum safe capacity and leaves post-Isha empty', () => {
    const { slots, capDeficitCups } = buildDailyHydrationSchedule({ ...fast, bedtimeMin: 1240, activeTargetCups: 12 });
    expect(minutes(slots)).toEqual([230, 255, 1080, 1115, 1140, 1175]);
    expect(capDeficitCups).toBe(6);
  });

  it('blocks last night’s post-midnight Isha after normalizing a pre-midnight wake', () => {
    const input = {
      ...fast, fajr: 50, wakeMin: 1430, maghrib: 1340, bedtimeMin: 30, activeTargetCups: 2,
      prayerBlockedWindows: [prayer('isha', 2, 20)],
    };
    const sameIsha = buildDailyHydrationSchedule(input);
    expect(sameIsha.slots[0]).toMatchObject({ timeMinutes: 25, windowAr: 'السحور' });
    const previousIsha = { window: prayer('isha', 2, 28), maghrib: 1340 };
    const previous = buildDailyHydrationSchedule({ ...input, previousIsha });
    expect(previous.slots[0]).toMatchObject({ timeMinutes: 35, windowAr: 'السحور' });
  });

  it('moves the electrolyte to the silent Iftar cup if Suhoor is unavailable', () => {
    const { slots } = buildDailyHydrationSchedule({ ...fast, wakeMin: 255 });
    expect(slots[0]).toMatchObject({ cupIndex: 1, timeMinutes: 1080, kind: 'wake_electrolyte', windowAr: 'عند الإفطار', silent: true });
    expect(slots.filter((slot) => slot.kind === 'wake_electrolyte')).toHaveLength(1);
  });
});

const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation & { timeZone: string } =>
  ({ id, nameEn: id, nameAr: id, lat, lng, timeZone, tzOffsetHours: 0 });
const cities = [
  city('Quito', -0.18, -78.47, 'America/Guayaquil'), city('Cairo', 30.04, 31.24, 'Africa/Cairo'),
  city('Cape Town', -33.92, 18.42, 'Africa/Johannesburg'), city('London', 51.51, -0.13, 'Europe/London'),
  city('Reykjavik', 64.15, -21.94, 'Atlantic/Reykjavik'), city('Tromso', 69.65, 18.96, 'Europe/Oslo'),
];

it.each(cities)('validates 365 normal and fasting schedules in $id', (location) => {
  const profile = { ...DEFAULT_LIFE_PROFILE, currentTimeZone: location.timeZone, fastingDays: [], prayerDurations: {
    fajr: 40, dhuhr: 20, asr: 20, maghrib: 20, isha: 20, jumuah: 50,
  } };
  Object.freeze(profile.prayerDurations);
  const prayerDay = (iso: string) => calculateEgyptianPrayerTimes(location, new Date(`${iso}T12:00:00Z`))
    .map((item) => Object.freeze(item));
  let yesterdayPrayers = prayerDay('2026-12-31');
  let prayers = prayerDay('2027-01-01');
  let checked = 0;
  for (let day = 0; day < 365; day++) {
    const todayIso = addDaysToIso('2027-01-01', day);
    const tomorrowIso = addDaysToIso(todayIso, 1);
    const tomorrowPrayers = prayerDay(tomorrowIso);
    const todayWeekday = new Date(`${todayIso}T12:00:00Z`).getUTCDay();
    const fajr = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 285;
    const previous = resolvePrayerWindows(yesterdayPrayers, profile, (todayWeekday + 6) % 7).find((w) => w.prayer.id === 'isha');
    const windows = resolvePrayerWindows(prayers, profile, todayWeekday);

    for (const fastingOverride of ['normal', 'fasting'] as const) {
      const fasting = fastingOverride === 'fasting';
      const plan = computeDailyRhythmPlan(profile, prayers, {
        todayIso, tomorrowIso, todayWeekday, tomorrowWeekday: (todayWeekday + 1) % 7, timeZone: location.timeZone,
        yesterdayPrayers, tomorrowPrayers, fastingOverride, isRamadanToday: false, isRamadanTomorrow: false,
        specialFastTodayAr: null, specialFastTomorrowAr: null,
      });
      const label = `${location.id} ${todayIso} ${fastingOverride}`;
      const target = computeScientificHydration(profile, fasting).activeTargetCups;
      const slots = plan.hydrationSlots;
      const bed = plan.bedtimeMin < 720 ? plan.bedtimeMin + 1440 : plan.bedtimeMin;
      const wake = plan.dayStartMin - fajr > 720 ? plan.dayStartMin - 1440 : plan.dayStartMin;
      expect(slots.length + (plan.hydrationCapDeficitCups ?? 0), label).toBe(target);
      expect(plan.activeTargetCups, label).toBe(slots.length);
      expect(plan.activeTargetMl, label).toBe(slots.length * plan.cupSizeMl);

      for (const [i, slot] of slots.entries()) {
        const minute = slot.timeMinutes;
        const inside = (start: number, end: number) => minute >= start && minute <= end;
        expect(slot.cupIndex, label).toBe(i + 1);
        expect(minute, label).toBeGreaterThanOrEqual(Math.max(0, wake));
        expect(minute, label).toBeLessThanOrEqual(1435);
        if (i) expect(minute - slots[i - 1].timeMinutes, label).toBeGreaterThanOrEqual(25);
        if (slot.silent) expect(minute, label).toBe(plan.maghribMin);
        else {
          expect(minute % 5, label).toBe(0);
          expect(minute, label).toBeLessThanOrEqual(bed - (fasting ? 60 : 120));
        }
        if (fasting) expect(minute <= fajr - 10 || minute >= plan.maghribMin, label).toBe(true);
        const prayerCollision = windows.some((window) => {
          if (slot.silent && window.prayer.id === 'maghrib') return false;
          if (inside(window.startMin - 3, window.endMin)) return true;
          return window.prayer.id !== 'isha' && (inside(window.startMin - 1443, window.endMin - 1440)
            || inside(window.startMin + 1437, window.endMin + 1440));
        });
        expect(prayerCollision, label).toBe(false);
        if (previous) expect(inside(previous.startMin - 1443, previous.endMin - 1440), label).toBe(false);
        for (const [start, duration] of [[plan.qailulahStartMin, plan.qailulahDurationMin], [plan.postFajrStartMin, plan.postFajrDurationMin]]) {
          if (start == null || !duration) continue;
          const dry = duration >= 40 ? Math.min(60, Math.floor(duration / 2)) : 0;
          for (const shift of [-1440, 0, 1440]) expect(inside(start - dry + shift, start + duration - 1 + shift), label).toBe(false);
        }
      }
      checked++;
    }
    yesterdayPrayers = prayers;
    prayers = tomorrowPrayers;
  }
  expect(checked).toBe(730);
}, 20_000);

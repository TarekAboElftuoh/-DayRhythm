import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit, HabitMagnet, HabitSunSessions, LifeProfile } from '../../types/dayrhythm';
import { computeSunlightSessionsWithCloud } from '../../app/sunlightHelpers';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { detachTime24, magnetBackupAnchor, magnetLabelAr, resolveMagnetSlots, type ResolveMagnetSlotsInput } from './habitMagnet';
import { sanitizeDynamicHabit } from '../../firebase/sanitizeHabit';
import { resolveHabitAlarmMin } from './habitSchedule';
import { ISO, linked, plan, prayers, profile } from './magnetFixtures.test-helpers';

const resolve = (habits: DynamicHabit[], patch: Partial<ResolveMagnetSlotsInput> = {}) =>
  resolveMagnetSlots({ habits, todayIso: ISO, weekday: 2, prayers, plan, profile, ...patch });
const start = (habit: DynamicHabit, patch: Partial<ResolveMagnetSlotsInput> = {}) => resolve([habit], patch).get(habit.id)?.startMin;

const afterDhuhr = linked('a', 'dhuhr', 'after');
const beforeDhuhr = linked('b', 'dhuhr', 'before');
const durations = (dhuhr: number): LifeProfile => ({ ...profile, prayerDurations: { ...profile.prayerDurations!, dhuhr } });
const sun = (endMinutes: number, extra: Partial<HabitSunSessions[number]> = {}): HabitSunSessions =>
  [{ id: 'morning', startMinutes: 375, windowEndMinutes: 435, endMinutes, ...extra }];

describe('resolveMagnetSlots', () => {
  it('follows a prayer whose duration grows from 20 to 25 minutes', () => {
    expect(start(afterDhuhr)).toBe(740);
    expect(start(afterDhuhr, { profile: durations(25) })).toBe(745);
    expect(start(beforeDhuhr, { profile: durations(25) })).toBe(start(beforeDhuhr));
  });

  it('follows a shifted adhan on both edges', () => {
    const later = prayers.map((p) => (p.id === 'dhuhr' ? { ...p, adhanMinutes: 727 } : p));
    expect(start(afterDhuhr, { prayers: later })).toBe(747);
    expect(start(beforeDhuhr, { prayers: later })).toBe(707);
  });

  it('ends "before" at the pre-adhan guard', () => {
    expect(resolve([beforeDhuhr]).get('b')?.endMin).toBe(715);
    expect(resolve([beforeDhuhr], { profile: { ...profile, adhanLeadMinutes: 15 } }).get('b')?.endMin).toBe(705);
  });

  it('keeps the stuck edge when the habit duration changes', () => {
    const longer = { durationMin: 30 };
    expect(resolve([{ ...beforeDhuhr, ...longer }]).get('b')).toMatchObject({ startMin: 685, endMin: 715 });
    expect(resolve([{ ...afterDhuhr, ...longer }]).get('a')).toMatchObject({ startMin: 740, endMin: 770 });
  });

  it("uses the Jumu'ah length and name on Friday", () => {
    expect(start(afterDhuhr, { weekday: 5, todayIso: '2026-12-04' })).toBe(770);
    expect(magnetLabelAr(afterDhuhr.magnet!, true)).toBe('بعد الجمعة');
  });

  it('"after sun" follows the session end, as Auto mode or a shifted noon session moves it', () => {
    const h = linked('s', 'sun-morning', 'after');
    expect(start(h, { sunSessions: sun(387) })).toBe(387);
    expect(start(h, { sunSessions: sun(393) })).toBe(393);
  });

  it('a sun snooze moves "after" only', () => {
    const snoozed = sun(397, { startMinutes: 385, snoozeMin: 10 });
    expect(start(linked('s', 'sun-morning', 'after'), { sunSessions: snoozed })).toBe(397);
    expect(start(linked('s', 'sun-morning', 'before'), { sunSessions: snoozed })).toBe(360);
    expect(start(linked('s', 'sun-morning', 'before'), { sunSessions: sun(387) })).toBe(360);
  });

  it('sunlight sessions expose the snooze already applied to them', () => {
    const run = (dateKey: string) =>
      computeSunlightSessionsWithCloud(prayers, null, DEFAULT_SUNLIGHT_SETTINGS, 0, { dateKey, offsets: { morning: 10, noon: 0, evening: 0 } }, ISO)
        .find((s) => s.id === 'morning')!;
    expect(run(ISO).snoozeMin).toBe(10);
    expect(run('2026-11-30').snoozeMin).toBe(0);
    expect(run(ISO).startMinutes - run(ISO).snoozeMin!).toBe(run('2026-11-30').startMinutes);
  });

  it('stacks the same side in saved order, and completing one never moves the other', () => {
    const pair = [linked('x', 'dhuhr', 'after'), linked('y', 'dhuhr', 'after')];
    expect([...resolve(pair).values()].map((s) => s.startMin)).toEqual([740, 755]);
    expect(resolve([{ ...pair[0], completedDates: [ISO] }, pair[1]]).get('y')?.startMin).toBe(755);
    const before = [linked('x', 'dhuhr', 'before'), linked('y', 'dhuhr', 'before')];
    expect([...resolve(before).values()].map((s) => s.startMin)).toEqual([700, 685]);
  });

  it('starts "after Fajr" at the live edge even during post-Fajr rest', () => {
    const rest = { ...plan, postFajrStartMin: 310, postFajrDurationMin: 30 } as DailyRhythmPlan;
    expect(resolve([linked('f', 'fajr', 'after')], { plan: rest }).get('f')).toMatchObject({ startMin: 310, endMin: 325, blocked: null });
  });

  it('shrinks at a prayer wall and blocks a link inside sleep', () => {
    const evening = linked('e', 'sun-evening', 'after', { durationMin: 30 });
    const slots = resolve([evening, linked('f', 'fajr', 'before')]);
    expect(slots.get('e')?.blocked).toBeNull();
    expect(slots.get('f')?.blocked?.kind).toBe('sleep');
    expect(resolveHabitAlarmMin(evening, ISO, prayers, plan, profile, undefined, slots)).toBe(slots.get('e')?.startMin);
  });

  it('recomputes a kept prayer link from the edge and honors the resize length', () => {
    const resized = linked('h', 'fajr', 'after', { dailyOverrides: { [ISO]: { keepLink: true, startMin: 400, durationMin: 12 } } });
    expect(resolve([resized]).get('h')).toMatchObject({ startMin: 310, endMin: 322 });
  });

  it.each([[8, 5], [5, 5], [4, 0]])('fits a single prayer link and a prayer range in %i minutes', (space, length) => {
    const times = prayers.map((p) => p.id === 'isha' ? { ...p, adhanMinutes: 1100 + 5 + space } : p);
    for (const magnet of [{ period: 'maghrib', edge: 'after' }, { period: 'maghrib', edge: 'after', untilPeriod: 'isha' }] as const) {
      const slot = resolve([linked('h', 'maghrib', 'after', { magnet })], { prayers: times }).get('h')!;
      if (length) expect(slot).toMatchObject({ startMin: 1100, endMin: 1100 + length, blocked: null });
      else expect(slot.blocked?.kind).toBe('prayer');
    }
  });

  it('applies the offset away from the period', () => {
    const offset = (edge: 'before' | 'after') => start(linked('o', 'dhuhr', edge, { magnet: { period: 'dhuhr', edge, offsetMin: 10 } }));
    expect(offset('after')).toBe(750);
    expect(offset('before')).toBe(690);
  });

  it('skips today overrides, fixed times, fasting, travel pause and off days', () => {
    const none = (h: DynamicHabit, patch: Partial<ResolveMagnetSlotsInput> = {}) => expect(resolve([h], patch).size).toBe(0);
    none({ ...afterDhuhr, dailyOverrides: { [ISO]: { startMin: 600 } } });
    none({ ...afterDhuhr, dailyOverrides: { [ISO]: { unplaced: true } } });
    none({ ...afterDhuhr, fixedTime24: '10:00' });
    none({ ...afterDhuhr, skipOnFasting: true }, { plan: { ...plan, isFastingToday: true } });
    none(afterDhuhr, { pausedHabitIds: new Set(['a']) });
    none({ ...afterDhuhr, cadence: 'weekly', daysOfWeek: [3] });
    none({ ...afterDhuhr, status: 'planned' });
  });

  it('only reads prayers and profile', () => {
    const before = JSON.stringify([prayers, profile]);
    resolve([afterDhuhr, beforeDhuhr]);
    expect(JSON.stringify([prayers, profile])).toBe(before);
  });

  it('names a backup anchor and a 5-minute detach time rounded away from the period', () => {
    expect(magnetBackupAnchor(beforeDhuhr.magnet!)).toBe('duha');
    expect(magnetBackupAnchor({ period: 'sun-noon', edge: 'after' })).toBe('sun-noon-end');
    expect(detachTime24(beforeDhuhr.magnet!, 698)).toBe('11:35');
    expect(detachTime24(afterDhuhr.magnet!, 733)).toBe('12:15');
  });
});

describe('range habits (between two anchors)', () => {
  const range = (id: string, period: HabitMagnet['period'], until: HabitMagnet['period'], extra: Partial<HabitMagnet> = {}) =>
    linked(id, period, 'after', { magnet: { period, edge: 'after', untilPeriod: until, ...extra } });
  const slot = (h: DynamicHabit, patch: Partial<ResolveMagnetSlotsInput> = {}) => resolve([h], patch).get(h.id);

  it('spans Maghrib end to the pre-adhan guard of Isha', () => {
    expect(slot(range('r', 'maghrib', 'isha'))).toMatchObject({ startMin: 1100, endMin: 1165, blocked: null });
    expect(slot(range('w', 'isha', 'sleep'))).toMatchObject({ endMin: 1380, blocked: null });
    expect(slot(range('w', 'wake', 'sleep'))).toMatchObject({ startMin: 310, endMin: 715, blocked: null });
  });

  it('follows Friday Dhuhr and names both anchors', () => {
    const h = range('f', 'dhuhr', 'asr');
    expect(slot(h, { weekday: 5, todayIso: '2026-12-04' })).toMatchObject({ startMin: 770, endMin: 910 });
    expect(magnetLabelAr(range('m', 'maghrib', 'isha').magnet!)).toBe('بين المغرب والعشاء');
    expect(magnetLabelAr(h.magnet!, true)).toBe('بين الجمعة والعصر');
  });

  it('rejects reversed and tiny windows, and trims around Asr', () => {
    expect(slot(range('x', 'maghrib', 'fajr'))?.blocked).not.toBeNull();
    expect(slot(range('t', 'maghrib', 'isha', { offsetMin: 58, untilOffsetMin: 5 }))?.blocked).not.toBeNull();
    expect(slot(range('t5', 'maghrib', 'isha', { offsetMin: 55, untilOffsetMin: 5 }))?.blocked).toBeNull();
    expect(slot(range('c', 'dhuhr', 'maghrib'))).toMatchObject({ startMin: 740, endMin: 910, blocked: null });
  });

  it('expands or shrinks as either magnet shifts', () => {
    const evening = range('e', 'sun-evening', 'sleep');
    const eveningSun = (endMinutes: number): HabitSunSessions =>
      [{ id: 'evening', startMinutes: 1200, windowEndMinutes: 1260, endMinutes }];
    expect(slot(evening, { sunSessions: eveningSun(1220) })).toMatchObject({ startMin: 1220, endMin: 1380, blocked: null });
    expect(slot(evening, { sunSessions: eveningSun(1210), plan: { ...plan, bedtimeMin: 1390 } }))
      .toMatchObject({ startMin: 1210, endMin: 1390, blocked: null });
    expect(slot(evening, { sunSessions: eveningSun(1230), plan: { ...plan, bedtimeMin: 1370 } }))
      .toMatchObject({ startMin: 1230, endMin: 1370, blocked: null });
  });

  it('ends at the actual bedtime on the next civil date', () => {
    const lateSleep = { ...plan, bedtimeMin: 60 };
    expect(slot(range('r', 'isha', 'sleep'), { plan: lateSleep }))
      .toMatchObject({ endMin: 1500, blocked: null });
  });

  it('uses the earliest largest gap around a nap and an exclusive habit', () => {
    const h = range('r', 'dhuhr', 'asr');
    const nap = { ...plan, qailulahStartMin: 790, qailulahDurationMin: 30 };
    const exclusive = linked('x', 'dhuhr', 'after', { fixedTime24: '14:30', durationMin: 10, lockMerge: true });
    expect(resolve([h, exclusive], { plan: nap }).get(h.id)).toMatchObject({ startMin: 740, endMin: 790, blocked: null });
  });

  it('trims where three pinned habits already overlap', () => {
    const h = range('r', 'maghrib', 'isha');
    const fixed = ['a', 'b', 'c'].map((id) => linked(id, 'maghrib', 'after', { fixedTime24: '18:20', durationMin: 30 }));
    expect(resolve([h, ...fixed]).get(h.id)).toMatchObject({ startMin: 1130, endMin: 1165, blocked: null });
  });

  it('reports the blocking nap or Suhoor when no gap remains', () => {
    const nap = { ...plan, qailulahStartMin: 740, qailulahDurationMin: 170 };
    expect(slot(range('n', 'dhuhr', 'asr'), { plan: nap })?.blocked?.kind).toBe('nap');
    const fasting = { ...plan, dayStartMin: 225, todaySuhoorStartMin: 225, isFastingToday: true };
    expect(slot(range('s', 'wake', 'fajr'), { plan: fasting })?.blocked?.kind).toBe('suhoor');
  });

  it('reports the exclusive habit when it fills the gap left by a nap', () => {
    const h = range('r', 'dhuhr', 'asr');
    const nap = { ...plan, qailulahStartMin: 740, qailulahDurationMin: 80 };
    const exclusive = linked('x', 'dhuhr', 'after', { fixedTime24: '13:40', durationMin: 90, lockMerge: true });
    expect(resolve([h, exclusive], { plan: nap }).get(h.id)?.blocked?.kind).toBe('habit');
  });

  it('leaves a range on a switched-off sun session unplaced', () => {
    expect(slot(range('s', 'sun-morning', 'dhuhr'), { sunSessions: sun(387) })?.blocked).toBeNull();
    expect(slot(range('s', 'sun-morning', 'dhuhr'), { sunSessions: sun(387, { enabled: false }) })?.blocked).not.toBeNull();
  });

  it('keeps single-magnet habits on identical minutes', () => {
    const singles = [afterDhuhr, beforeDhuhr, linked('d', 'dhuhr', 'after')];
    const alone = resolve(singles);
    const withRange = resolve([range('r', 'maghrib', 'isha'), ...singles]);
    for (const h of singles) expect(withRange.get(h.id)).toEqual(alone.get(h.id));
  });

  it('sanitizes only valid ranges', () => {
    const clean = (m: HabitMagnet) => sanitizeDynamicHabit({ id: 'hab_x', title: 't', magnet: m }).magnet;
    expect(clean({ period: 'maghrib', edge: 'after', untilPeriod: 'isha', untilOffsetMin: 5 })).toMatchObject({ untilPeriod: 'isha', untilOffsetMin: 5 });
    expect(clean({ period: 'maghrib', edge: 'after', untilPeriod: 'maghrib' })?.untilPeriod).toBeUndefined();
    expect(clean({ period: 'maghrib', edge: 'after', untilPeriod: 'wake' })?.untilPeriod).toBeUndefined();
    expect(clean({ period: 'maghrib', edge: 'before', untilPeriod: 'isha' })?.untilPeriod).toBeUndefined();
  });
});

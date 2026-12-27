import { formatMinutes12h } from '../../../engines/prayerEngine';
import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit, GeoLocation, LifeProfile, PrayerTimeItem, ScheduleBlock } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../../engines/rhythm/constants';
import { buildDayContext } from '../../../engines/rhythm/dayContext';
import { getTimeZoneUtcOffsetHours } from '../../../engines/prayerEngine';
import { checkHabitChoiceConflict, conflictMessageAr, edgeChoice, type HabitChoice } from './habitChoiceConflict';

const prayer = (id: PrayerTimeItem['id'], nameAr: string, adhanMinutes: number) =>
  ({ id, nameAr, adhanMinutes, isObligatory: true }) as PrayerTimeItem;

const loc = (id: string, lat: number, lng: number, timeZone: string): GeoLocation => ({
  id, nameAr: id, nameEn: id, lat, lng, timeZone, tzOffsetHours: getTimeZoneUtcOffsetHours(timeZone),
});
const MANSOURA = loc('mansoura', 31.0409, 31.3785, 'Africa/Cairo');
const LONDON = loc('london', 51.5074, -0.1278, 'Europe/London');

const base: HabitChoice = {
  magnet: null,
  magnetSlot: undefined,
  anchor: 'any-free-slot',
  fixedTime24: '',
  durationMin: 30,
  todayIso: '2026-12-03',
  prayers: [
    prayer('fajr', 'الفجر', 300), prayer('dhuhr', 'الظهر', 720), prayer('asr', 'العصر', 900),
    prayer('maghrib', 'المغرب', 1050), prayer('isha', 'العشاء', 1140),
  ],
  plan: { wakeMin: 270, bedtimeMin: 1380, qailulahStartMin: null, qailulahDurationMin: 0, weekday: 4, isFastingToday: false } as DailyRhythmPlan,
  profile: DEFAULT_LIFE_PROFILE as LifeProfile,
  occupiedBlocks: [],
};

const suhoor = { kind: 'suhoor' as const, startMin: 255, endMin: 300, reasonAr: 'يتعارض مع وقت السحور' };
const beforeFajr = { period: 'fajr' as const, edge: 'before' as const };

describe('checkHabitChoiceConflict', () => {
  it('reports the blocked reason of the selected link, with no suggestion', () => {
    const r = checkHabitChoiceConflict({ ...base, magnet: beforeFajr, magnetSlot: { startMin: 260, endMin: 290, blocked: suhoor } });
    expect(r).toMatchObject({ hasConflict: true, warnings: [suhoor.reasonAr], suggestedTime24: null, suggestedTime12Ar: null });
    expect(conflictMessageAr(r, beforeFajr)).toBe('«قبل الفجر»: يتعارض مع وقت السحور');
    expect(r.overlapAr).toBe(`${formatMinutes12h(260, 'ar')} – ${formatMinutes12h(290, 'ar')}`);
  });

  it('is silent about the suhoor block when that side is not selected', () => {
    const r = checkHabitChoiceConflict({ ...base, magnet: { period: 'fajr', edge: 'after' }, magnetSlot: { startMin: 600, endMin: 630, blocked: null } });
    expect(r.hasConflict).toBe(false);
    expect(conflictMessageAr(r, { period: 'fajr', edge: 'after' })).toBeNull();
  });

  it('ignores a stale slot once the link is removed', () => {
    expect(checkHabitChoiceConflict({ ...base, magnetSlot: { startMin: 260, endMin: 290, blocked: suhoor } }).hasConflict).toBe(false);
  });

  it('checks a fixed time against prayers, night sleep, and out-of-day boundary', () => {
    expect(checkHabitChoiceConflict({ ...base, fixedTime24: '12:00' }).warnings[0]).toContain('الظهر');
    expect(checkHabitChoiceConflict({ ...base, fixedTime24: '23:55', durationMin: 5 }).warnings[0]).toContain('النوم');
    expect(checkHabitChoiceConflict({ ...base, fixedTime24: '23:50', durationMin: 15 }).warnings[0]).toContain('حدود اليوم');
    expect(checkHabitChoiceConflict({ ...base, fixedTime24: '10:00' }).hasConflict).toBe(false);
  });

  it('says nothing for "any free slot" or a short linked habit', () => {
    expect(checkHabitChoiceConflict(base).hasConflict).toBe(false);
    const short = { ...base, durationMin: 5, magnet: beforeFajr, magnetSlot: { startMin: 295, endMin: 300, blocked: null } };
    expect(checkHabitChoiceConflict(short).hasConflict).toBe(false);
  });

  it('matches placer on Mansoura 2026-01-01 wake:after, 05:09 dur 5 flush to guard, and post-Fajr rest', () => {
    const ctx = buildDayContext({ iso: '2026-01-01', location: MANSOURA, timeZone: MANSOURA.timeZone!, profile: DEFAULT_LIFE_PROFILE });
    const dayBase: HabitChoice = { ...base, todayIso: ctx.iso, prayers: ctx.prayers, plan: ctx.plan, profile: DEFAULT_LIFE_PROFILE };
    const wakeLink = checkHabitChoiceConflict({
      ...dayBase, durationMin: 15, magnet: { period: 'wake', edge: 'after' },
      magnetSlot: { startMin: 304, endMin: 314, blocked: null },
    });
    expect(wakeLink.hasConflict).toBe(false);

    // Fixed 05:09 dur 5 ends at 05:14 (Fajr guard 05:14) -> drops 10-min pad (D5), no conflict.
    const flush = checkHabitChoiceConflict({
      ...base, prayers: [prayer('fajr', 'الفجر', 319), ...base.prayers.slice(1)],
      plan: { ...base.plan, wakeMin: 270 }, fixedTime24: '05:09', durationMin: 5,
    });
    expect(flush.hasConflict).toBe(false);

    // Post-Fajr rest slot reports rest/nap reason.
    const hitRest = checkHabitChoiceConflict({
      ...base,
      plan: { ...base.plan, postFajrStartMin: 340, postFajrDurationMin: 45 },
      fixedTime24: '05:45', durationMin: 15,
    });
    expect(hitRest.hasConflict).toBe(true);
    expect(hitRest.warnings[0]).toMatch(/راحة|القيلولة|النوم|الفجر/);
  });

  it('London 2026-05-17 01:25 has no sleep warning; 2026-05-19 00:00 hits wrapped Isha', () => {
    const may17 = buildDayContext({ iso: '2026-05-17', location: LONDON, timeZone: LONDON.timeZone!, profile: DEFAULT_LIFE_PROFILE });
    expect(checkHabitChoiceConflict({
      ...base, todayIso: may17.iso, prayers: may17.prayers, plan: may17.plan, fixedTime24: '01:25', durationMin: 15,
    }).hasConflict).toBe(false);

    const may19 = buildDayContext({ iso: '2026-05-19', location: LONDON, timeZone: LONDON.timeZone!, profile: DEFAULT_LIFE_PROFILE });
    const hitIsha = checkHabitChoiceConflict({
      ...base, todayIso: may19.iso, prayers: may19.prayers, plan: may19.plan, fixedTime24: '00:00', durationMin: 15,
    });
    expect(hitIsha.hasConflict).toBe(true);
    expect(hitIsha.warnings[0]).toContain('العشاء');
  });

  it('applies D2 (soft event note), D3 (Suhoor silent), and reports habit clash', () => {
    const fasting = checkHabitChoiceConflict({
      ...base, plan: { ...base.plan, isFastingToday: true, wakeMin: 255, todaySuhoorStartMin: 255 },
      fixedTime24: '04:40', durationMin: 15,
    });
    expect(fasting.hasConflict).toBe(false);

    const existing: DynamicHabit = {
      id: 'hab_existing', title: 'قراءة', status: 'active', anchor: 'after-isha',
      fixedTime24: '20:00', durationMin: 30, completedDates: [], lockMerge: true,
    };
    const clash = checkHabitChoiceConflict({ ...base, habits: [existing], fixedTime24: '20:10', durationMin: 15 });
    expect(clash.hasConflict).toBe(true);
    expect(clash.warnings[0]).toContain('قراءة');

    const evt = { id: 'ev1', startMin: 600, durationMin: 60, categoryAr: 'اجتماع الفريق' } as ScheduleBlock;
    const soft = checkHabitChoiceConflict({ ...base, occupiedBlocks: [evt], fixedTime24: '10:15', durationMin: 15 });
    expect(soft.hasConflict).toBe(false);
    expect(soft.softNoteAr).toContain('اجتماع الفريق');
  });
});

describe('edgeChoice', () => {
  const linked = { period: 'dhuhr' as const, edge: 'before' as const, offsetMin: 15 };

  it('resets the gap when switching between قبل and بعد', () => {
    expect(edgeChoice(linked, 'dhuhr', 'after')).toEqual({ period: 'dhuhr', edge: 'after' });
  });

  it('keeps the gap when the same side is tapped again', () => {
    expect(edgeChoice(linked, 'dhuhr', 'before')).toEqual(linked);
  });

  it('starts without a gap from no link or another period', () => {
    expect(edgeChoice(null, 'asr', 'before')).toEqual({ period: 'asr', edge: 'before' });
    expect(edgeChoice(linked, 'asr', 'before')).toEqual({ period: 'asr', edge: 'before' });
  });
});

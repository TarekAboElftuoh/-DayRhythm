import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../../engines/rhythm/constants';
import { checkHabitChoiceConflict, conflictMessageAr, edgeChoice, type HabitChoice } from './habitChoiceConflict';

const prayer = (id: PrayerTimeItem['id'], nameAr: string, adhanMinutes: number) =>
  ({ id, nameAr, adhanMinutes, isObligatory: true }) as PrayerTimeItem;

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
    expect(r).toEqual({ hasConflict: true, warnings: [suhoor.reasonAr], suggestedTime24: null, suggestedTime12Ar: null });
    expect(conflictMessageAr(r, beforeFajr)).toBe('«قبل الفجر»: يتعارض مع وقت السحور');
  });

  it('is silent about the suhoor block when that side is not selected', () => {
    const r = checkHabitChoiceConflict({ ...base, magnet: { period: 'fajr', edge: 'after' }, magnetSlot: { startMin: 600, endMin: 630, blocked: null } });
    expect(r.hasConflict).toBe(false);
    expect(conflictMessageAr(r, { period: 'fajr', edge: 'after' })).toBeNull();
  });

  it('ignores a stale slot once the link is removed', () => {
    expect(checkHabitChoiceConflict({ ...base, magnetSlot: { startMin: 260, endMin: 290, blocked: suhoor } }).hasConflict).toBe(false);
  });

  it('checks a fixed time against prayers and the night across midnight', () => {
    expect(checkHabitChoiceConflict({ ...base, fixedTime24: '12:00' }).warnings[0]).toContain('الظهر');
    expect(checkHabitChoiceConflict({ ...base, fixedTime24: '23:55' }).warnings[0]).toContain('النوم');
    expect(checkHabitChoiceConflict({ ...base, fixedTime24: '10:00' }).hasConflict).toBe(false);
  });

  it('says nothing for "any free slot" or a short linked habit', () => {
    expect(checkHabitChoiceConflict(base).hasConflict).toBe(false);
    const short = { ...base, durationMin: 5, magnet: beforeFajr, magnetSlot: { startMin: 295, endMin: 300, blocked: null } };
    expect(checkHabitChoiceConflict(short).hasConflict).toBe(false);
  });
});

describe('post-Fajr rest (habits only)', () => {
  const rested: HabitChoice = { ...base, plan: { ...base.plan, postFajrStartMin: 351, postFajrDurationMin: 375 } };

  it('warns a habit set inside the rest, not outside it or as a reminder', () => {
    expect(checkHabitChoiceConflict({ ...rested, fixedTime24: '06:00' }).warnings.join()).toContain('راحة ما بعد الفجر');
    expect(checkHabitChoiceConflict({ ...rested, fixedTime24: '13:00' }).warnings.join()).not.toContain('راحة');
    expect(checkHabitChoiceConflict({ ...rested, fixedTime24: '06:00', reminderOnly: true }).hasConflict).toBe(false);
  });

  it('leaves Suhoor to the save-time question', () => {
    const fasting = { ...base, plan: { ...base.plan, isFastingToday: true, todaySuhoorStartMin: 275 } };
    expect(checkHabitChoiceConflict({ ...fasting, fixedTime24: '04:40' }).warnings.join()).not.toContain('السحور');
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

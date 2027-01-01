import { describe, expect, it } from 'vitest';
import type { MedAnchorContext } from '../../../engines/rhythm/medAnchorEdge';
import { buildMedLockedIntervals, findLockedAt, t24ToMin } from '../../dashboard/medLockedAnchors';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../../types/dayrhythm';
import { addFixedDose, doseMinute, linkDose, moveDose, nudgeDose, isMovedOffPrayer, removeDoseAt, shiftAll, unlinkDose, type DoseEnv, type Doses } from './doseEdits';
import { buildPreset, detectPreset, every8Start, spreadThree, type MedPresetId } from './medPresets';

const prayers = ([['fajr', 'الفجر', 320], ['dhuhr', 'الظهر', 718], ['asr', 'العصر', 887], ['maghrib', 'المغرب', 1026], ['isha', 'العشاء', 1109]] as const)
  .map(([id, nameAr, adhanMinutes]) => ({ id, nameAr, adhanMinutes, isObligatory: true })) as unknown as PrayerTimeItem[];
const profile = { adhanLeadMinutes: 0, prayerDurations: { fajr: 40, dhuhr: 20, asr: 20, maghrib: 20, isha: 20, jumuah: 50 } } as unknown as LifeProfile;

function env(wake = 300, bed = 1380): DoseEnv {
  const plan = { dayStartMin: wake, wakeMin: wake, bedtimeMin: bed, weekday: 1 } as unknown as DailyRhythmPlan;
  return { ctx: { prayers, plan, profile } as MedAnchorContext, locked: buildMedLockedIntervals(prayers, plan, profile) };
}
const EMPTY: Doses = { times24: [], doseAnchors: {} };
const minutes = (d: Doses, e = env()) => d.times24.map((_, i) => doseMinute(d, i, e.ctx));

describe('presets', () => {
  it('fills the usual times', () => {
    expect(buildPreset('once', EMPTY, env()).times24).toEqual(['08:00']);
    expect(buildPreset('twice', EMPTY, env()).times24).toEqual(['08:00', '20:00']);
    expect(buildPreset('every8', EMPTY, env()).times24).toEqual(['06:00', '14:00', '22:00']);
    expect(minutes(buildPreset('sleep', EMPTY, env()))).toEqual([1365]);
  });

  it.each([[300, 1380], [330, 1410], [360, 60], [420, 1440 - 5], [840, 360]])('never lands a dose in a prayer or in sleep (wake %i, bed %i)', (wake, bed) => {
    const e = env(wake, bed);
    for (const id of ['once', 'twice', 'sleep', 'custom'] as MedPresetId[]) {
      for (const min of minutes(buildPreset(id, EMPTY, e), e)) expect(findLockedAt(min, e.locked), `${id} ${min}`).toBeNull();
    }
    for (const min of minutes(spreadThree(e), e)) expect(findLockedAt(min, e.locked)).toBeNull();
  });

  it('follows the prayers with links, not fixed times', () => {
    const d = buildPreset('prayers', EMPTY, env());
    expect(Object.values(d.doseAnchors).map((a) => a.ref)).toEqual(['dhuhr', 'maghrib']);
    expect(minutes(d)).toEqual([755, 1060]);
  });

  it('has no 8-hour start when the night is longer than 8 hours, and spreads three doses instead', () => {
    const e = env(450, 1350);
    expect(every8Start(e.locked)).toBeNull();
    expect(new Set(spreadThree(e).times24).size).toBe(3);
  });

  it('prefers an 8-hour start whose doses also end before a prayer', () => {
    // Asr starts at 14:12, so 06:00 would put the 14:00 dose against it.
    const e = env();
    const locked = [...e.locked.filter((l) => !l.labelAr.includes('العصر')), { startMin: 847, endMin: 872, labelAr: 'صلاة العصر' }];
    expect(every8Start(locked)).not.toBe(360);
    for (const min of [0, 480, 960].map((m) => every8Start(locked)! + m)) expect(findLockedAt(min + 14, locked)).toBeNull();
  });

  it('custom keeps the doses that are already there', () => {
    const d: Doses = { times24: ['09:10'], doseAnchors: {} };
    expect(buildPreset('custom', d, env())).toBe(d);
  });

  it('reads every preset back from its doses', () => {
    for (const id of ['once', 'twice', 'every8', 'prayers', 'sleep'] as MedPresetId[]) {
      expect(detectPreset(buildPreset(id, EMPTY, env()))).toBe(id);
    }
    expect(detectPreset(EMPTY)).toBeNull();
    expect(detectPreset({ times24: ['08:00', '12:00', '20:00'], doseAnchors: {} })).toBe('custom');
    expect(detectPreset({ times24: ['08:00', '12:35'], doseAnchors: { '12:35': { ref: 'dhuhr', edge: 'after', offsetMin: 15 } } })).toBe('custom');
    expect(detectPreset({ times24: ['05:15'], doseAnchors: { '05:15': { ref: 'wake', edge: 'after', offsetMin: 15 } } })).toBe('custom');
  });
});

describe('dose edits', () => {
  const two: Doses = { times24: ['08:00', '20:00'], doseAnchors: {} };

  it('moves one dose and keeps its place in the list', () => {
    expect(moveDose(two, 0, 1260, env().ctx).times24).toEqual(['21:00', '20:00']);
    expect(moveDose(two, 0, 1200, env().ctx)).toBe(two);
  });

  it('steps over a prayer and over another dose', () => {
    const d: Doses = { times24: ['11:50', '12:20'], doseAnchors: {} };
    expect(nudgeDose(d, 0, 5, env()).times24[0]).toBe('12:25');
    expect(nudgeDose(d, 1, -5, env()).times24[1]).toBe('11:45');
  });

  it('steps across the night to the next waking minute', () => {
    expect(nudgeDose({ times24: ['22:55'], doseAnchors: {} }, 0, 5, env()).times24).toEqual(['05:00']);
  });

  it('keeps 8 hours between doses when all move', () => {
    expect(shiftAll({ times24: ['06:00', '14:00', '22:00'], doseAnchors: {} }, 120).times24).toEqual(['08:00', '16:00', '00:00']);
  });

  it('links a dose without changing its key, then changes only the offset', () => {
    const e = env();
    const linked = linkDose(two, 0, { ref: 'dhuhr', edge: 'after', offsetMin: 15 }, e.ctx);
    expect(linked.times24).toEqual(two.times24);
    expect(doseMinute(linked, 0, e.ctx)).toBe(755);
    expect(doseMinute(nudgeDose(linked, 0, 5, e), 0, e.ctx)).toBe(760);
    expect(nudgeDose(linked, 0, -60, e).doseAnchors['08:00'].offsetMin).toBe(0);
    expect(unlinkDose(linked, 0, e)).toEqual({ times24: ['12:35', '20:00'], doseAnchors: {} });
  });

  it('a dose before a prayer moves earlier with a larger offset and never into the prayer', () => {
    const e = env();
    const d = linkDose(two, 0, { ref: 'dhuhr', edge: 'before', offsetMin: 15 }, e.ctx);
    expect(doseMinute(nudgeDose(d, 0, -5, e), 0, e.ctx)).toBeLessThan(doseMinute(d, 0, e.ctx));
    let close = d;
    for (let i = 0; i < 10; i += 1) close = nudgeDose(close, 0, 5, e);
    expect(findLockedAt(doseMinute(close, 0, e.ctx), e.locked)).toBeNull();
  });

  it('a waking link that falls in Fajr shows its real time, and its buttons really move it', () => {
    const e = env();
    const d = linkDose(two, 0, { ref: 'wake', edge: 'after', offsetMin: 15 }, e.ctx);
    const at = (x: Doses) => doseMinute(x, 0, e.ctx);
    expect(at(d)).toBe(310);
    expect(isMovedOffPrayer(d, 0, e.ctx)).toBe(true);
    expect(at(nudgeDose(d, 0, 5, e))).toBe(360);
    expect(at(nudgeDose(d, 0, -5, e))).toBe(305);
    expect(isMovedOffPrayer(nudgeDose(d, 0, -5, e), 0, e.ctx)).toBe(false);
  });

  it('a waking link does not ring together with a dose already at that prayer edge', () => {
    const e = env();
    const d = linkDose({ times24: ['08:00', '05:10'], doseAnchors: {} }, 0, { ref: 'wake', edge: 'after', offsetMin: 15 }, e.ctx);
    expect(Object.keys(d.doseAnchors)).toEqual(['08:00']);
    expect(new Set(minutes(d)).size).toBe(2);
  });

  it('two doses never share a minute, and there are at most six', () => {
    const e = env();
    let d = linkDose({ times24: ['08:00', '12:35'], doseAnchors: {} }, 0, { ref: 'dhuhr', edge: 'after', offsetMin: 15 }, e.ctx);
    expect(new Set(minutes(d)).size).toBe(2);
    for (let i = 0; i < 9; i += 1) d = addFixedDose(d, e);
    expect(d.times24).toHaveLength(6);
    expect(new Set(minutes(d)).size).toBe(6);
    expect(new Set(d.times24).size).toBe(6);
    for (const key of d.times24.slice(1)) expect(findLockedAt(t24ToMin(key)!, e.locked)).toBeNull();
  });

  it('removing a dose drops its link', () => {
    const d = linkDose(two, 0, { ref: 'sleep', edge: 'before', offsetMin: 15 }, env().ctx);
    expect(removeDoseAt(d, 0)).toEqual({ times24: ['20:00'], doseAnchors: {} });
  });
});

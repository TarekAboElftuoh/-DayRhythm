import { describe, expect, it } from 'vitest';
import type { MedAnchorRef, MedDoseAnchor } from '../../types/dayrhythm';
import { allowedMedAnchorEdges, medPrayerEdgeAnchor, resolveMedAnchorMinutes, resolvePrayerCollisionSmart, type MedAnchorContext } from './medAnchorEdge';
import { plan, prayers, profile } from './magnetFixtures.test-helpers';

const ctx: MedAnchorContext = { prayers, plan, profile };
const at = (ref: MedAnchorRef, edge: MedDoseAnchor['edge'], offsetMin: number, c: MedAnchorContext = ctx) =>
  resolveMedAnchorMinutes({ ref, edge, offsetMin }, c);

describe('resolvePrayerCollisionSmart', () => {
  const windows = [Object.freeze({ prayer: { id: 'fajr' as const }, startMin: 270, endMin: 310 })];

  it.each([
    [275, 'before', 260],
    [305, 'after', 310],
  ])('shifts minute %i to the %s edge', (minute, chosenSide, resolvedMin) => {
    expect(resolvePrayerCollisionSmart(minute, windows)).toEqual({
      resolvedMin, collidedPrayer: 'fajr', chosenSide, beforeMin: 260, afterMin: 310,
    });
  });

  it('falls back to after when the before slot is inside overnight sleep', () => {
    expect(resolvePrayerCollisionSmart(275, windows, { startMin: 1380, endMin: 270 }))
      .toMatchObject({ resolvedMin: 310, chosenSide: 'after' });
  });

  it('includes the start of the pre-buffer and excludes the end of the window', () => {
    expect(resolvePrayerCollisionSmart(265, windows)).toMatchObject({ resolvedMin: 260 });
    expect(resolvePrayerCollisionSmart(310, windows)).toBeNull();
    expect(resolvePrayerCollisionSmart(264, windows)).toBeNull();
  });

  it('wraps the pre-buffer across midnight and snaps strictly before it', () => {
    const midnight = [{ prayer: { id: 'isha' as const }, startMin: 1442, endMin: 1462 }];
    expect(resolvePrayerCollisionSmart(1438, midnight)).toEqual({
      resolvedMin: 1435, collidedPrayer: 'isha', chosenSide: 'before', beforeMin: 1435, afterMin: 25,
    });
  });

  it('round-trips off-grid edge choices with stored five-minute offsets', () => {
    const offGrid = { ...ctx, prayers: prayers.map((prayer) => prayer.id === 'fajr'
      ? { ...prayer, adhanMinutes: 272 } : prayer) };
    const before = medPrayerEdgeAnchor('fajr', 'before', offGrid);
    const after = medPrayerEdgeAnchor('fajr', 'after', offGrid);
    expect(before.offsetMin).toBe(10);
    expect(after.offsetMin).toBe(0);
    expect(resolveMedAnchorMinutes(before, offGrid)).toBe(265);
    expect(resolveMedAnchorMinutes(after, offGrid)).toBe(315);
  });
});

describe('allowedMedAnchorEdges', () => {
  it('wake after, sleep before, prayers both', () => {
    expect(allowedMedAnchorEdges('wake')).toEqual(['after']);
    expect(allowedMedAnchorEdges('sleep')).toEqual(['before']);
    for (const p of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const) {
      expect(allowedMedAnchorEdges(p)).toEqual(['before', 'after']);
    }
  });
});

describe('resolveMedAnchorMinutes', () => {
  // adhan / window end (profile: fajr 40, others 20)
  const table: Array<[MedAnchorRef, number, number]> = [
    ['fajr', 270, 310],
    ['dhuhr', 720, 740],
    ['asr', 915, 935],
    ['maghrib', 1080, 1100],
    ['isha', 1170, 1190],
  ];
  it.each(table)('%s: before = actual adhan - offset, after = window end + offset', (ref, adhan, end) => {
    expect(at(ref, 'before', 0)).toBe(adhan);
    expect(at(ref, 'before', 30)).toBe(adhan - 30);
    expect(at(ref, 'after', 0)).toBe(end);
    expect(at(ref, 'after', 15)).toBe(end + 15);
  });

  it('wake = dayStartMin + offset, not tonight wakeMin', () => {
    const c = { ...ctx, plan: { ...plan, dayStartMin: 300, wakeMin: 420 } };
    expect(at('wake', 'after', 30, c)).toBe(330);
  });

  it('sleep = bedtimeMin - offset', () => {
    expect(at('sleep', 'before', 60)).toBe(1320);
  });

  it('wraps across midnight onto 0..1439', () => {
    expect(at('sleep', 'before', 30, { ...ctx, plan: { ...plan, bedtimeMin: 10 } })).toBe(1420);
    expect(at('wake', 'after', 30, { ...ctx, plan: { ...plan, dayStartMin: 1430 } })).toBe(20);
    const late = prayers.map((p) => (p.id === 'isha' ? { ...p, adhanMinutes: 30 } : p));
    expect(at('isha', 'after', 0, { ...ctx, prayers: late })).toBe(50);
    expect(at('isha', 'before', 0, { ...ctx, prayers: late })).toBe(30);
  });

  it('snaps to the 5-min grid', () => {
    expect(at('wake', 'after', 2)).toBe(300);
    expect(at('wake', 'after', 3)).toBe(305);
  });

  it('rejects disallowed edges', () => {
    expect(at('wake', 'before', 10)).toBeNull();
    expect(at('sleep', 'after', 10)).toBeNull();
  });

  it('null when the prayer is missing', () => {
    expect(at('asr', 'before', 0, { ...ctx, prayers: prayers.filter((p) => p.id !== 'asr') })).toBeNull();
  });

  it('does not mutate inputs', () => {
    const snap = JSON.stringify({ prayers, profile });
    at('dhuhr', 'after', 10);
    expect(JSON.stringify({ prayers, profile })).toBe(snap);
  });
});

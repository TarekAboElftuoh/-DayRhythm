import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { HabitMagnetPeriod, LifeProfile, PrayerDurations } from '../../../types/dayrhythm';
import { prayerPreBuffer } from '../../../engines/prayer/prayerGuard';
import { resolvePrayerWindows } from '../../../engines/prayer/prayerWindows';
import { habitHardIntervals } from '../../../engines/rhythm/anchorMatrix';
import { previewMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { ISO, plan, prayers, profile, sunSessions } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import { findLockedCollision } from '../../../engines/rhythm/timelineIntervals';
import { conflictWalls, habitSpan, wallOverlaps } from './dialDuration';
import { HabitDialArtwork } from './HabitDialArtwork';
import { HabitDialPrayerLayer } from './HabitDialPrayerLayer';
import { linkedDialMin, resolveDialTimeTarget, wrapDayMin } from './habitDialMath';
import { dialHandle, minArcPath, minToDeg, pt, R_HANDLE, R_IN, R_RIM } from './radialDialMath';
import { buildMagnetPeriods, buildPrayerArcs, resolveDialEdges } from './useHabitMagnets';

const PRAYERS: ReadonlyArray<Extract<HabitMagnetPeriod, 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'>> = [
  'fajr', 'dhuhr', 'asr', 'maghrib', 'isha',
];

function dialPipeline(
  customPrayers: typeof prayers,
  customProfile: LifeProfile,
  weekday = 2,
  durationMin = 30,
  reminderOnly = false,
) {
  const windows = resolvePrayerWindows(customPrayers, customProfile, weekday);
  const arcs = buildPrayerArcs(windows, customProfile);
  const periods = buildMagnetPeriods(plan, customPrayers, windows, sunSessions, weekday);
  const ctx = { todayIso: ISO, weekday, prayers: customPrayers, plan, profile: customProfile, sunSessions };
  const edges = resolveDialEdges(periods, sunSessions, ctx);

  const snapAndRender = (period: HabitMagnetPeriod, edge: 'before' | 'after') => {
    const targetEdge = edges.find((e) => e.period === period && e.edge === edge)!;
    const res = resolveDialTimeTarget({
      raw: wrapDayMin(targetEdge.min),
      edges,
      heldEdge: null,
      magnets: [],
      span: reminderOnly ? 0 : durationMin,
      heldMagnet: null,
      prayers: customPrayers,
      dailyRhythmPlan: plan,
    });
    expect(res).toMatchObject({ kind: 'edge', edge: { period, edge } });
    const magnet = { period, edge };
    const slot = previewMagnetSlot(null, magnet, durationMin, [], ctx, undefined, reminderOnly);
    expect(slot).toBeDefined();
    const startMin = linkedDialMin(slot, magnet, sunSessions)!;
    const displayDur = reminderOnly ? 0 : slot!.endMin > slot!.startMin ? slot!.endMin - slot!.startMin : durationMin;
    const handle = dialHandle(startMin, displayDur, edge, null);
    const html = renderToStaticMarkup(h(HabitDialArtwork, {
      activeKey: null, anyFree: false, bound: null, conflicting: Boolean(slot!.blocked),
      dailyRhythmPlan: plan, displayDur, habitDurationMin: durationMin, habitMagnet: magnet,
      handle, reminderOnly, sectors: [], snapPulse: 0,
      magnetState: { arcs, bands: [], sessions: [] },
    } as never));
    return { targetEdge, slot: slot!, handle, html };
  };

  return { arcs, edges, snapAndRender };
}

describe('prayer arc, live settings, and handle snap 1:1 parity', () => {
  it('shifting adhanLeadMinutes moves prayer arc start, guard rim, before edge, and handle identically while adhan & after stay locked', () => {
    for (const lead of [0, 5, 10, 15, 25, 30]) {
      const p: LifeProfile = { ...profile, adhanLeadMinutes: lead };
      const guard = prayerPreBuffer(p);
      const { arcs, snapAndRender } = dialPipeline(prayers, p);
      const dhuhr = arcs.find((a) => a.period === 'dhuhr')!;
      expect(dhuhr).toEqual({ period: 'dhuhr', adhan: 720, from: 720 - guard, to: 740 });

      const layerHtml = renderToStaticMarkup(h(HabitDialPrayerLayer, { arcs: [dhuhr], period: 'dhuhr' }));
      const guardStart = pt(R_RIM, minToDeg(720 - guard));
      const adhanTickA = pt(R_RIM - 3, minToDeg(720));
      const adhanTickB = pt(R_IN, minToDeg(720));
      const prayerEnd = pt(R_RIM, minToDeg(740));
      // One rim from the "before" magnet edge to the "after" magnet edge; the Adhan is a tick inside it.
      expect(layerHtml).toContain(`M${guardStart.x} ${guardStart.y}A${R_RIM} ${R_RIM} 0 0 1 ${prayerEnd.x} ${prayerEnd.y}`);
      expect(layerHtml).toContain(`d="${minArcPath(720 - guard, 740)}"`);
      expect(layerHtml).toContain(`x1="${adhanTickA.x}" y1="${adhanTickA.y}" x2="${adhanTickB.x}" y2="${adhanTickB.y}"`);
      expect(layerHtml).not.toContain('<circle');

      const before = snapAndRender('dhuhr', 'before');
      const after = snapAndRender('dhuhr', 'after');
      expect(before.targetEdge.min).toBe(720 - guard);
      expect(before.handle).toEqual({ side: 'before', min: 720 - guard });
      expect(minToDeg(before.handle.min)).toBe(minToDeg(dhuhr.from));
      const hpBefore = pt(R_HANDLE, minToDeg(720 - guard));
      expect(before.html).toContain(`cx="${hpBefore.x}" cy="${hpBefore.y}" r="9"`);

      expect(after.targetEdge.min).toBe(740);
      expect(after.handle).toEqual({ side: 'after', min: 740 });
      expect(minToDeg(after.handle.min)).toBe(minToDeg(dhuhr.to));
    }
  });

  it('changing per-prayer durations (including Friday Jumuah) moves prayer arc end, after edge, and handle identically while from & adhan stay locked', () => {
    const baseDur: PrayerDurations = { fajr: 30, dhuhr: 20, asr: 20, maghrib: 20, isha: 20, jumuah: 40 };
    const grownDur: PrayerDurations = { fajr: 50, dhuhr: 30, asr: 30, maghrib: 30, isha: 30, jumuah: 60 };

    for (const [weekday, durations] of [[2, baseDur], [2, grownDur], [5, baseDur], [5, grownDur]] as const) {
      const p: LifeProfile = { ...profile, adhanLeadMinutes: 12, prayerDurations: durations };
      const { arcs, snapAndRender } = dialPipeline(prayers, p, weekday);
      for (const id of PRAYERS) {
        const adhan = prayers.find((x) => x.id === id)!.adhanMinutes;
        const durKey = id === 'dhuhr' && weekday === 5 ? 'jumuah' : id;
        const expectedTo = adhan + durations[durKey];
        const arc = arcs.find((a) => a.period === id)!;
        expect(arc).toEqual({ period: id, adhan, from: adhan - 12, to: expectedTo });

        const after = snapAndRender(id, 'after');
        expect(after.targetEdge.min).toBe(expectedTo);
        expect(after.handle).toEqual({ side: 'after', min: expectedTo });
        expect(minToDeg(after.handle.min)).toBe(minToDeg(arc.to));
        const hp = pt(R_HANDLE, minToDeg(expectedTo));
        expect(after.html).toContain(`cx="${hp.x}" cy="${hp.y}" r="9"`);
      }
    }
  });

  it('snaps every prayer edge across durations, reminderOnly, and active habitPause to exact visual coordinates with zero drift', () => {
    const pausedProfile: LifeProfile = {
      ...profile,
      adhanLeadMinutes: 15,
      habitPause: { kind: 'rest', startDate: ISO, endDate: ISO },
    };
    for (const [dur, reminderOnly] of [[10, false], [30, false], [60, false], [30, true]] as const) {
      const { arcs, snapAndRender } = dialPipeline(prayers, pausedProfile, 2, dur, reminderOnly);
      for (const id of PRAYERS) {
        const arc = arcs.find((a) => a.period === id)!;
        const before = snapAndRender(id, 'before');
        const after = snapAndRender(id, 'after');
        expect(before.handle).toEqual({ side: 'before', min: wrapDayMin(arc.from) });
        expect(after.handle).toEqual({ side: 'after', min: wrapDayMin(arc.to) });
        expect(wallOverlaps(habitSpan(before.handle.min, dur, 'before'), conflictWalls([], [arc]))).toEqual([]);
        expect(wallOverlaps(habitSpan(after.handle.min, dur, 'after'), conflictWalls([], [arc]))).toEqual([]);
      }
    }
  });

  it('locks wrapped post-midnight Isha arc, magnet edges, handle angle, and conflictWalls parity across 00:00', () => {
    const lateIshaPrayers = prayers.map((x) => (x.id === 'isha' ? { ...x, adhanMinutes: 4 } : x));
    const p: LifeProfile = { ...profile, adhanLeadMinutes: 15, prayerDurations: { ...profile.prayerDurations!, isha: 25 } };
    const { arcs, snapAndRender } = dialPipeline(lateIshaPrayers, p, 2, 15, false);
    const isha = arcs.find((a) => a.period === 'isha')!;
    expect(isha).toEqual({ period: 'isha', adhan: 1444, from: 1429, to: 1469 });

    const before = snapAndRender('isha', 'before');
    expect(before.handle).toEqual({ side: 'before', min: 1429 });
    expect(minToDeg(before.handle.min)).toBe(minToDeg(isha.from));

    const after = snapAndRender('isha', 'after');
    expect(after.handle).toEqual({ side: 'after', min: 29 });
    expect(minToDeg(after.handle.min) % 360).toBe(minToDeg(isha.to) % 360);

    // conflictWalls folds wrapped Isha onto [0, 29] & [1429, 1440], matching habitHardIntervals.
    const walls = conflictWalls([], [isha]);
    const hardPrayers = habitHardIntervals(lateIshaPrayers, plan, p, 2).filter((w) => w.kind === 'prayer');
    for (const start of [0, 10, 25, 30, 1415, 1425, 1430]) {
      const hit = wallOverlaps(habitSpan(start, 10, 'after'), walls).length > 0;
      const expected = findLockedCollision(start, start + 10, hardPrayers) !== null;
      expect(hit).toBe(expected);
    }
  });
});

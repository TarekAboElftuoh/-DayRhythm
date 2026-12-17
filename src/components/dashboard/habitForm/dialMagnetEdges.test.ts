import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LifeProfile } from '../../../types/dayrhythm';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { prayerSpans } from '../../../engines/prayer/prayerSpans';
import { ISO, plan, prayers, profile, sunSessions } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import { outsidePrayers } from './dialDuration';
import { HabitDialArtwork } from './HabitDialArtwork';
import { blockedOverlap } from './habitChoiceConflict';
import { buildDialSectorRuns, buildDialSectors, wrapDayMin } from './habitDialMath';
import { minArcPath, minToDeg, pt, R_HANDLE, ringArc, SUN_ARC_R } from './radialDialMath';
import { buildMagnetPeriods, buildPrayerArcs, resolveDialEdges } from './useHabitMagnets';

const ishaLate = prayers.map((p) => (p.id === 'isha' ? { ...p, adhanMinutes: 4 } : p));

function setup(lead: number, list = prayers) {
  const p: LifeProfile = { ...profile, adhanLeadMinutes: lead };
  const spans = prayerSpans(list, p, 2);
  const arcs = buildPrayerArcs(spans);
  const ctx = { todayIso: ISO, weekday: 2, prayers: list, plan, profile: p, sunSessions };
  const edges = resolveDialEdges(buildMagnetPeriods(plan, list, spans, sunSessions, 2), sunSessions, ctx);
  const sectors = buildDialSectors(buildDialSectorRuns(list, plan), list, plan, p, 30);
  return { arcs, edges, sectors };
}

const render = (arcs: ReturnType<typeof setup>['arcs'], sectors: ReturnType<typeof setup>['sectors'], sessions = sunSessions) =>
  renderToStaticMarkup(h(HabitDialArtwork, {
    activeKey: 'after-dhuhr', anyFree: false, bound: null, conflicting: false, dailyRhythmPlan: plan,
    displayDur: 30, habitDurationMin: 30, habitMagnet: { period: 'dhuhr', edge: 'after' },
    handle: { min: 740, side: 'after' }, reminderOnly: false, sectors, snapPulse: 0,
    magnetState: { arcs, bands: [], sessions },
  } as never));

describe('dial magnet edges = drawn prayer edges', () => {
  it('keeps the original palette, ticks and handle halo (no hatching)', () => {
    const { arcs, sectors } = setup(0);
    const html = render(arcs, sectors);
    for (const tint of ['#34d399', '#38bdf8', '#facc15']) expect(html).toContain(`fill="${tint}"`);
    expect(html).toContain('r="15"');
    expect(html).not.toContain('<pattern');
    expect(html).not.toContain('url(#');
    expect(html).not.toContain('NaN');
  });

  for (const [label, lead, list] of [['lead 0', 0, prayers], ['lead 30', 30, prayers], ['wrapped Isha', 15, ishaLate]] as const) {
    it(`${label}: every before/after magnet sits on the drawn block edge, and the sector seams meet it there`, () => {
      const { arcs, edges, sectors } = setup(lead, list);
      const html = render(arcs, sectors);
      const pieces = sectors.flatMap((s) => outsidePrayers(s.from, s.to, arcs));
      const seams = new Set(pieces.flatMap((x) => [wrapDayMin(x.from), wrapDayMin(x.to)]));
      for (const a of arcs) {
        const before = edges.find((e) => e.period === a.period && e.edge === 'before')!;
        const after = edges.find((e) => e.period === a.period && e.edge === 'after')!;
        expect(wrapDayMin(before.min)).toBe(wrapDayMin(a.from));
        expect(wrapDayMin(after.min)).toBe(wrapDayMin(a.to));
        expect(html).toContain(`d="${minArcPath(a.from, a.to)}"`);
        // The handle centre on the track and the block edge share one angle.
        expect(pt(R_HANDLE, minToDeg(before.min)).x).toBeCloseTo(pt(R_HANDLE, minToDeg(a.from)).x, 9);
        expect(seams.has(wrapDayMin(a.from))).toBe(true);
        expect(seams.has(wrapDayMin(a.to))).toBe(true);
      }
      // No tinted sector piece is drawn inside a prayer block.
      for (const x of pieces) {
        for (const a of arcs) {
          for (const shift of [-1440, 0, 1440]) {
            expect(Math.min(x.to, a.to + shift) <= Math.max(x.from, a.from + shift)).toBe(true);
          }
        }
      }
    });
  }

  it('cuts a hairline at an edge buried inside the next prayer block (long lead on a short day)', () => {
    const tight = prayers.map((p) => (p.id === 'asr' ? { ...p, adhanMinutes: 760 } : p));
    const { arcs, sectors } = setup(30, tight);
    const dhuhr = arcs.find((a) => a.period === 'dhuhr')!;
    const asr = arcs.find((a) => a.period === 'asr')!;
    expect(asr.from).toBeLessThan(dhuhr.to);
    const html = render(arcs, sectors);
    expect(html).toContain(`data-prayer-edge="${dhuhr.to}"`);
    expect(html).toContain(`data-prayer-edge="${asr.from}"`);
  });

  it('draws a snoozed sun session from its "before" magnet edge', () => {
    const { arcs, edges } = setup(0);
    const snoozed = sunSessions.map((s, i) => (i === 0 ? { ...s, snoozeMin: 20 } : s));
    const html = render(arcs, [], snoozed);
    const s = snoozed[0];
    expect(html).toContain(`d="${ringArc(SUN_ARC_R, s.startMinutes - 20, s.endMinutes ?? s.startMinutes)}"`);
    const ctxEdges = resolveDialEdges([{ period: `sun-${s.id}` }], snoozed, {
      todayIso: ISO, weekday: 2, prayers, plan, profile, sunSessions: snoozed,
    });
    expect(ctxEdges.find((e) => e.edge === 'before')?.min).toBe(s.startMinutes - 20);
    expect(edges.length).toBeGreaterThan(0);
  });
});

describe('calm conflict warning: when + why', () => {
  it('reports the habit minutes inside the wall, and flags the pre-Adhan guard', () => {
    const wall = { kind: 'prayer' as const, startMin: 705, endMin: 740, reasonAr: 'يتعارض مع صلاة dhuhr', labelAr: 'dhuhr' };
    expect(blockedOverlap({ startMin: 690, endMin: 715 }, wall, prayers)).toEqual({
      overlapAr: `${formatMinutes12h(705, 'ar')} – ${formatMinutes12h(715, 'ar')}`, beforeAdhan: true,
    });
    expect(blockedOverlap({ startMin: 715, endMin: 730 }, wall, prayers).beforeAdhan).toBe(false);
  });

  it('gives no time for a dayless reason', () => {
    const none = { kind: 'anchor_unavailable' as const, startMin: 0, endMin: 0, reasonAr: 'x' };
    expect(blockedOverlap({ startMin: 0, endMin: 30 }, none, prayers)).toEqual({ overlapAr: null, beforeAdhan: false });
  });
});

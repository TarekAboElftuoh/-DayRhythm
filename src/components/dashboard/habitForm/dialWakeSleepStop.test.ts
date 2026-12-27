import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, HabitMagnet } from '../../../types/dayrhythm';
import { resolvePrayerWindows } from '../../../engines/prayer/prayerWindows';
import { previewMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { ISO, plan, prayers, profile, sunSessions } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import { dialWalls, wallBands } from './dialWalls';
import { HabitDialArtwork } from './HabitDialArtwork';
import { buildDialMagnets, linkedDialMin, resolveDialTimeTarget, wrapDayMin } from './habitDialMath';
import { dialHandle, MAGNET, SECTOR_EDGE, TINTS } from './radialDialMath';
import { buildMagnetPeriods, resolveDialEdges } from './useHabitMagnets';

const DURS = [1, 5, 10, 15, 30, 55, 60, 61, 90, 120, 180];
const PLANS: Array<[string, DailyRhythmPlan]> = [
  ['bed 23:00, wake 05:30', { ...plan, wakeMin: 330, dayStartMin: 330 } as DailyRhythmPlan],
  ['bed 00:30 (past midnight), wake 05:30', { ...plan, wakeMin: 330, dayStartMin: 330, bedtimeMin: 30 } as DailyRhythmPlan],
];

const setup = (day: DailyRhythmPlan) => {
  const ctx = { todayIso: ISO, weekday: 2, prayers, plan: day, profile, sunSessions };
  const periods = buildMagnetPeriods(day, prayers, resolvePrayerWindows(prayers, profile, 2), sunSessions, 2);
  const edges = resolveDialEdges(periods, sunSessions, ctx);
  const at = (m: HabitMagnet) => edges.find((e) => e.period === m.period && e.edge === m.edge)!;
  return { ctx, edges, sleep: at(SECTOR_EDGE['before-sleep']!), wake: at({ period: 'wake', edge: 'after' }) };
};

describe('wake and sleep: one stop on the dial, the handle lands on it 1:1', () => {
  it('a tap on before-sleep links the sleep magnet edge itself; after-wake keeps its anchor', () => {
    expect(SECTOR_EDGE).toEqual({ 'before-sleep': { period: 'sleep', edge: 'before' } });
    for (const [, day] of PLANS) {
      const { sleep, wake } = setup(day);
      expect(sleep).toBeDefined();
      expect(wake).toBeDefined();
    }
  });

  it('after-wake inside the Fajr block is pushed onto the Fajr line end, never a floating stop', () => {
    const { edges } = setup(plan); // wake 05:00 sits inside the Fajr block (04:25 - 05:10)
    const fajrEnd = edges.find((e) => e.period === 'fajr' && e.edge === 'after')!.min;
    for (const dur of DURS) {
      const wakeStop = buildDialMagnets(prayers, plan, profile, sunSessions, dur).find((m) => m.key === 'after-wake')!;
      expect(wakeStop.min).toBe(fajrEnd);
    }
  });

  for (const [name, day] of PLANS) {
    it(`${name}: a drag has a single wake and a single sleep stop, never a second one nearby`, () => {
      const { edges, sleep, wake } = setup(day);
      const target = (raw: number) =>
        resolveDialTimeTarget({ raw, edges, heldEdge: null, prayers, dailyRhythmPlan: day });
      for (const e of [sleep, wake]) {
        for (let d = -MAGNET; d <= MAGNET; d++) {
          expect(target(wrapDayMin(e.min + d))).toMatchObject({ kind: 'edge', edge: { period: e.period, edge: e.edge } });
        }
        for (const d of [-10, -8, -6, 6, 8, 10]) expect(target(wrapDayMin(e.min + d)).kind).toBe('minute');
      }
    });

    it(`${name}: the linked handle sits exactly on the edge for every duration (1..180)`, () => {
      const { ctx, sleep, wake } = setup(day);
      for (const dur of DURS) {
        for (const [e, side] of [[sleep, 'before'], [wake, 'after']] as const) {
          const magnet = { period: e.period, edge: e.edge };
          const slot = previewMagnetSlot(null, magnet, dur, [], ctx)!;
          expect(slot.blocked).toBeNull();
          const handle = dialHandle(linkedDialMin(slot, magnet, sunSessions)!, slot.endMin - slot.startMin, side, null);
          expect(handle.min).toBe(wrapDayMin(e.min));
        }
      }
    });

    it(`${name}: the drawn night-sleep band starts on the sleep edge and ends on the wake edge`, () => {
      const { ctx, sleep, wake } = setup(day);
      const bands = wallBands(dialWalls(ctx, { sleepLink: false }, [])).filter((b) => b.kind === 'sleep');
      expect(bands.some((b) => b.from === wrapDayMin(sleep.min))).toBe(true);
      expect(bands.some((b) => b.to === wrapDayMin(wake.min))).toBe(true);
    });
  }

  it('draws no separate wake / sleep tick: only the 24 hour ticks and the handle stem are lines', () => {
    const html = renderToStaticMarkup(h(HabitDialArtwork, {
      activeKey: 'before-sleep', anyFree: false, bound: null, conflicting: false,
      displayDur: 10, habitDurationMin: 10, habitMagnet: { period: 'sleep', edge: 'before' }, reminderOnly: false,
      handle: { min: 1380, side: 'before' }, snapPulse: 0, sectors: [],
      magnetState: { arcs: [], bands: [], sessions: [] },
    } as never));
    expect(html.match(/<line /g)).toHaveLength(25);
    for (const key of ['before-sleep', 'after-wake'] as const) expect(html).not.toContain(`stroke="${TINTS[key]}"`);
    expect(html).not.toContain('stroke-dasharray');
    expect(html).not.toContain('NaN');
  });
});

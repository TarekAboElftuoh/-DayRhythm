import { describe, expect, it } from 'vitest';
import { createSanitizedHabit } from '../../../app/habitHandlerHelpers';
import { resolvePrayerWindows } from '../../../engines/prayer/prayerWindows';
import { gateSunSessions } from '../../../engines/rhythm/anchorMatrix';
import { magnetBackupAnchor, previewMagnetSlot, resolveMagnetSlots } from '../../../engines/rhythm/habitMagnet';
import { ISO, plan, prayers, profile, sunSessions } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import type { HabitMagnet, HabitMagnetPeriod, HabitSunSessions } from '../../../types/dayrhythm';
import { dragGap, GAP_PX_PER_MIN } from '../../habits/HabitGapStrip';
import { resolveDialTimeTarget } from './habitDialMath';
import { buildHabitPayload } from './habitPayload';
import { edgeKey, nearestEdge, type DialEdge } from './radialDialMath';
import { buildMagnetPeriods, dialSunSessions, evaluateSideReason, resolveDialEdges } from './useHabitMagnets';

const windows = resolvePrayerWindows(prayers, profile, 2);
const ctxFor = (sessions: HabitSunSessions) => ({
  todayIso: ISO,
  weekday: 2,
  prayers,
  plan,
  profile,
  sunSessions: sessions,
});

const previewFor = (sessions: HabitSunSessions, durationMin = 15, reminderOnly = false) =>
  (magnet: HabitMagnet, override?: HabitSunSessions) =>
    previewMagnetSlot(null, magnet, durationMin, [], ctxFor(override ?? sessions), undefined, reminderOnly);

describe('sunlight start-of-period dial magnet snap', () => {
  it('snaps to the start of every sunlight period on clear, cloudy, travel and quiet days', () => {
    const clear = sunSessions;
    const cloudy = gateSunSessions(sunSessions.map((s) => ({ ...s, isCloudBlocked: true })), {
      enabled: true, deferredByTravel: false, quietDay: false,
    });
    const travel = gateSunSessions(sunSessions, { enabled: true, deferredByTravel: true, quietDay: false });
    const quiet = gateSunSessions(sunSessions, { enabled: true, deferredByTravel: false, quietDay: true });

    for (const given of [clear, cloudy, travel, quiet]) {
      const sessions = dialSunSessions(given);
      expect(sessions).toHaveLength(sunSessions.length);
      const periods = buildMagnetPeriods(plan, prayers, windows, sessions, 2);
      const edges = resolveDialEdges(periods, sessions, ctxFor(sessions));

      for (const s of sessions) {
        const period = `sun-${s.id}` as HabitMagnetPeriod;
        // Exact start snaps to sun-*:before; approaching within 2 min also snaps cleanly to it.
        const exact = resolveDialTimeTarget({
          raw: s.startMinutes, edges, heldEdge: null, magnets: [], span: 15, heldMagnet: null, prayers, dailyRhythmPlan: plan,
        });
        expect(exact).toMatchObject({ kind: 'edge', edge: { period, edge: 'before', min: s.startMinutes } });

        const approach = resolveDialTimeTarget({
          raw: s.startMinutes - 2, edges, heldEdge: null, magnets: [], span: 15, heldMagnet: null, prayers, dailyRhythmPlan: plan,
        });
        expect(approach).toMatchObject({ kind: 'edge', edge: { period, edge: 'before', min: s.startMinutes } });
      }
    }
  });

  it('offers no sunlight edge for sessions switched off in settings', () => {
    const off = gateSunSessions(sunSessions.map((s) => ({ ...s, enabled: false })), {
      enabled: false, deferredByTravel: false, quietDay: false,
    });
    const sessions = dialSunSessions(off);
    const periods = buildMagnetPeriods(plan, prayers, windows, sessions, 2);
    const edges = resolveDialEdges(periods, sessions, ctxFor(sessions));
    expect(sessions).toEqual([]);
    expect([...periods, ...edges].filter((x) => x.period.startsWith('sun-'))).toEqual([]);
  });

  it('hands off cleanly to sun-*:before instead of letting an adjacent held edge swallow it', () => {
    // Short 6-min morning sun session: dragging counter-clockwise from after@381 to before@375.
    const shortSun: DialEdge[] = [
      { period: 'sun-morning', edge: 'before', min: 375 },
      { period: 'sun-morning', edge: 'after', min: 381 },
    ];
    expect(edgeKey(nearestEdge(375, shortSun, 'sun-morning:after')!)).toBe('sun-morning:before');
    expect(edgeKey(nearestEdge(377, shortSun, 'sun-morning:after')!)).toBe('sun-morning:before');

    // Noon sun starting immediately after Dhuhr (dhuhr:after@740 vs sun-noon:before@741).
    const noonPair: DialEdge[] = [
      { period: 'dhuhr', edge: 'after', min: 740 },
      { period: 'sun-noon', edge: 'before', min: 741 },
    ];
    expect(edgeKey(nearestEdge(740, noonPair, 'dhuhr:after')!)).toBe('dhuhr:after');
    expect(edgeKey(nearestEdge(741, noonPair, 'dhuhr:after')!)).toBe('sun-noon:before');
  });
});

describe('placing and saving habits "قبل" and "بعد" sunlight anchors', () => {
  it('never blocks "قبل" due to heavy clouds or paused sun, and allows flipping from "بعد" to "قبل"', () => {
    const cloudy = sunSessions.map((s) => ({ ...s, isCloudBlocked: true }));
    const preview = previewFor(cloudy, 15);

    for (const period of ['sun-morning', 'sun-evening'] as const) {
      expect(evaluateSideReason(period, 'before', preview, cloudy)).toBeNull();
      expect(evaluateSideReason(period, 'after', preview, cloudy)).toBeNull();
      // Dragging rightward across the anchor in RTL flips from "after" to "before".
      const flipped = dragGap({ edge: 'after', gap: 0 }, GAP_PX_PER_MIN * 6, ['before', 'after']);
      expect(flipped.edge).toBe('before');
    }
  });

  it('still reports a real structural prayer collision on timed sun-noon:before, while allowing reminderOnly', () => {
    const shiftedNoon = sunSessions.map((s) => (s.id === 'noon' ? { ...s, startMinutes: 741, endMinutes: 756, isCloudBlocked: true } : { ...s, isCloudBlocked: true }));
    const timedReason = evaluateSideReason('sun-noon', 'before', previewFor(shiftedNoon, 15, false), shiftedNoon);
    expect(timedReason).toContain('يتعارض مع صلاة');
    expect(timedReason).not.toContain('غيوم');

    const reminderReason = evaluateSideReason('sun-noon', 'before', previewFor(shiftedNoon, 15, true), shiftedNoon);
    expect(reminderReason).toBeNull();
  });

  it('round-trips payload, sanitization, and slot placement for both "قبل" and "بعد" sunlight anchors', () => {
    const cases: Array<{ period: HabitMagnetPeriod; edge: 'before' | 'after'; startMin: number; endMin: number }> = [
      { period: 'sun-morning', edge: 'before', startMin: 360, endMin: 375 },
      { period: 'sun-morning', edge: 'after', startMin: 387, endMin: 402 },
      { period: 'sun-evening', edge: 'before', startMin: 1035, endMin: 1050 },
      { period: 'sun-evening', edge: 'after', startMin: 1065, endMin: 1075 },
    ];

    for (const c of cases) {
      const magnet: HabitMagnet = { period: c.period, edge: c.edge };
      const fields = buildHabitPayload({
        anchor: magnetBackupAnchor(magnet),
        magnet,
        durationMin: 15,
        daysOfWeek: [],
        skipOnFasting: false,
        cadence: 'daily',
        dayOfMonth: 1,
        intervalDays: 0,
        intervalStartIso: ISO,
        biweeklyStartIso: ISO,
        fixedTime24: '',
        reminderOnly: false,
        lockMerge: false,
      });
      const saved = createSanitizedHabit({ title: 'قراءة', status: 'active', ...fields });
      expect(saved.magnet).toEqual(magnet);
      expect(saved.fixedTime24).toBeUndefined();

      const slot = resolveMagnetSlots({ ...ctxFor(sunSessions), habits: [saved] }).get(saved.id);
      expect(slot).toMatchObject({ startMin: c.startMin, endMin: c.endMin, blocked: null });
    }
  });
});

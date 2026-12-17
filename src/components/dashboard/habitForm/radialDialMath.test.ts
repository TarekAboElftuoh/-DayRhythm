import { describe, expect, it } from 'vitest';
import { resolvePrayerWindows } from '../../../engines/prayer/prayerWindows';
import { getHabitAnchorWindow } from '../../../engines/rhythm/habitAnchors';
import { resolvePinnedSlots } from '../../../engines/rhythm/habitPriority';
import { ISO, linked, plan, prayers, profile, sunSessions } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import { resolveMagnetEdge } from '../../../engines/rhythm/habitMagnet';
import {
  dialAnchorAt, dialHandle, durationArc, EDGE_RELEASE, edgeKey, holdsDialLink, MAGNET, nearestEdge, nearestMagnet, pt, R_HANDLE,
  sleepWakeTicks, type DialEdge, type Magnet,
} from './radialDialMath';
import { buildMagnetPeriods } from './useHabitMagnets';

const magnets: Magnet[] = [
  { key: 'after-dhuhr', min: 720 },
  { key: 'before-sleep', min: 1438 },
];

describe('nearestMagnet', () => {
  it('snaps only within 5 minutes', () => {
    expect(MAGNET).toBe(5);
    expect(nearestMagnet(715, magnets)?.key).toBe('after-dhuhr');
    expect(nearestMagnet(725, magnets)?.key).toBe('after-dhuhr');
    expect(nearestMagnet(714, magnets)).toBeNull();
    expect(nearestMagnet(705, magnets)).toBeNull();
  });

  it('wraps across midnight', () => {
    expect(nearestMagnet(2, magnets)?.key).toBe('before-sleep');
    expect(nearestMagnet(4, magnets)).toBeNull();
  });

  it('releases a held magnet only beyond 8 minutes, across midnight too', () => {
    expect(nearestMagnet(726, magnets)).toBeNull();
    expect(nearestMagnet(728, magnets, 'after-dhuhr')?.key).toBe('after-dhuhr');
    expect(nearestMagnet(729, magnets, 'after-dhuhr')).toBeNull();
    expect(nearestMagnet(6, magnets, 'before-sleep')?.key).toBe('before-sleep');
    expect(nearestMagnet(7, magnets, 'before-sleep')).toBeNull();
  });
});

describe('nearestEdge', () => {
  const edges: DialEdge[] = [
    { period: 'dhuhr', edge: 'before', min: 715 },
    { period: 'dhuhr', edge: 'after', min: 740 },
    { period: 'isha', edge: 'after', min: 1438 },
  ];
  const at = (handle: number, held: string | null = null) => {
    const e = nearestEdge(handle, edges, held);
    return e ? edgeKey(e) : null;
  };

  it('snaps when the handle reaches the edge, on either side', () => {
    expect(at(715)).toBe('dhuhr:before');
    expect(at(685)).toBeNull();
    expect(at(740)).toBe('dhuhr:after');
  });

  it('snaps within 5 minutes and releases only beyond 8', () => {
    expect(EDGE_RELEASE).toBe(8);
    expect(at(745)).toBe('dhuhr:after');
    expect(at(746)).toBeNull();
    expect(at(748, 'dhuhr:after')).toBe('dhuhr:after');
    expect(at(749, 'dhuhr:after')).toBeNull();
  });

  it('wraps across midnight', () => {
    expect(at(2)).toBe('isha:after');
  });
});

const lateNight = { ...plan, bedtimeMin: 30 };

describe('sleepWakeTicks', () => {
  it('stays on wake and bedtime while the duration-based anchor target moves', () => {
    const target = (dur: number) => getHabitAnchorWindow('before-sleep', prayers, plan, profile)!.end - dur;
    expect(target(15)).not.toBe(target(90));
    expect(sleepWakeTicks(plan)).toEqual([{ key: 'after-wake', min: 300 }, { key: 'before-sleep', min: 1380 }]);
  });

  it('places a post-midnight tick at the actual clock minute', () => {
    expect(sleepWakeTicks(lateNight)[1].min).toBe(30);
  });
});

describe('dialAnchorAt', () => {
  it('maps the hour up to bedtime to before-sleep', () => {
    const at = (min: number) => dialAnchorAt(min, prayers, plan);
    expect([at(1315), at(1320), at(1375), at(1380)]).toEqual(['after-isha', 'before-sleep', 'before-sleep', 'after-isha']);
  });

  it('caps before-sleep at 24:00 when bedtime is past midnight to match the engine (D4)', () => {
    const at = (min: number) => dialAnchorAt(min, prayers, lateNight);
    expect([at(1375), at(1380), at(1435), at(0)]).toEqual(['after-isha', 'before-sleep', 'before-sleep', 'after-isha']);
  });
});

describe('before-sleep link', () => {
  const slot = (day: typeof plan, reminderOnly: boolean, offsetMin = 0) =>
    resolvePinnedSlots({
      habits: [linked('h', 'sleep', 'before', { reminderOnly, magnet: { period: 'sleep', edge: 'before', offsetMin } })],
      todayIso: ISO, weekday: 2, prayers, plan: day, profile,
    }).get('h');

  it('places a reminder on the actual next-date sleep edge', () => {
    expect(slot(lateNight, true)).toMatchObject({ startMin: 1470, endMin: 1470, blocked: null });
    expect(slot(lateNight, true, 15)).toMatchObject({ startMin: 1455, blocked: null });
  });

  it('keeps a late reminder out of a prayer block', () => {
    const lateIsha = prayers.map((p) => (p.id === 'isha' ? { ...p, adhanMinutes: 25 } : p));
    const blocked = resolvePinnedSlots({
      habits: [linked('h', 'sleep', 'before', { reminderOnly: true })],
      todayIso: ISO, weekday: 2, prayers: lateIsha, plan: lateNight, profile,
    }).get('h')?.blocked;
    expect(blocked?.kind).toBe('prayer');
  });

  it('leaves timed habits and earlier bedtimes alone', () => {
    expect(slot(lateNight, false)).toMatchObject({ startMin: 1455, endMin: 1470, blocked: null });
    expect(slot(plan, true)).toMatchObject({ startMin: 1380, blocked: null });
  });
});

describe('holdsDialLink', () => {
  it('holds a wake or sleep link until the drag travels past 8 minutes, across midnight too', () => {
    expect([1410, 1418, 1419].map((m) => holdsDialLink('sleep', 1410, m))).toEqual([true, true, false]);
    expect([4, 5].map((m) => holdsDialLink('sleep', 1436, m))).toEqual([true, false]);
    expect([308, 309].map((m) => holdsDialLink('wake', 300, m))).toEqual([true, false]);
    expect(holdsDialLink('dhuhr', 700, 700)).toBe(false);
    expect(holdsDialLink(undefined, 700, 700)).toBe(false);
  });

  it('keeps stacked and offset sleep habits that the edge distance alone would release', () => {
    const slots = resolvePinnedSlots({
      habits: [linked('a', 'sleep', 'before'), linked('b', 'sleep', 'before'),
        linked('c', 'wake', 'after', { magnet: { period: 'wake', edge: 'after', offsetMin: 30 } })],
      todayIso: ISO, weekday: 2, prayers, plan, profile,
    });
    const edges: DialEdge[] = [{ period: 'sleep', edge: 'before', min: 1380 }, { period: 'wake', edge: 'after', min: 300 }];
    for (const [id, period, key] of [['b', 'sleep', 'sleep:before'], ['c', 'wake', 'wake:after']] as const) {
      const { startMin, endMin } = slots.get(id)!;
      const at = dialHandle(startMin, endMin - startMin, id === 'b' ? 'before' : 'after', null).min;
      expect(nearestEdge(at, edges, key)).toBeNull();
      expect(holdsDialLink(period, at, at)).toBe(true);
    }
  });
});

describe('dialHandle and durationArc', () => {
  const ctx = { todayIso: ISO, weekday: 2, prayers, plan, profile, sunSessions };
  const xy = (min: number) => `${pt(R_HANDLE, min / 4).x} ${pt(R_HANDLE, min / 4).y}`;
  const arc = (from: number, sweep: 0 | 1, to: number) => `M${xy(from)}A${R_HANDLE} ${R_HANDLE} 0 0 ${sweep} ${xy(to)}`;
  const placed = (period: 'dhuhr' | 'sleep' | 'wake', side: 'before' | 'after', offsetMin: number) => {
    const slot = resolvePinnedSlots({
      habits: [linked('h', period, side, { magnet: { period, edge: side, offsetMin } })],
      todayIso: ISO, weekday: 2, prayers, plan, profile,
    }).get('h')!;
    const dur = slot.endMin - slot.startMin;
    const handle = dialHandle(slot.startMin, dur, side, null);
    return { slot, dur, handle, edge: resolveMagnetEdge({ period, edge: side }, ctx)! };
  };

  it('pins a "before" handle on the magnet edge and sweeps the duration counter-clockwise', () => {
    for (const period of ['dhuhr', 'sleep'] as const) {
      for (const offset of [0, 10]) {
        const { slot, dur, handle, edge } = placed(period, 'before', offset);
        expect(handle).toEqual({ min: edge - offset, side: 'before' });
        expect(slot).toMatchObject({ startMin: edge - offset - dur, endMin: edge - offset });
        expect(durationArc(handle.min, dur, handle.side)).toBe(arc(handle.min, 0, slot.startMin));
      }
    }
  });

  it('pins an "after" handle on the magnet edge and sweeps the duration clockwise', () => {
    for (const period of ['dhuhr', 'wake'] as const) {
      for (const offset of [0, 10]) {
        const { slot, dur, handle, edge } = placed(period, 'after', offset);
        expect(handle).toEqual({ min: edge + offset, side: 'after' });
        expect(slot).toMatchObject({ startMin: edge + offset, endMin: edge + offset + dur });
        expect(durationArc(handle.min, dur, handle.side)).toBe(arc(handle.min, 1, slot.endMin));
      }
    }
  });

  it('treats an unlinked before-sleep anchor as "before", a fixed time as clockwise, a reminder as a point', () => {
    expect(dialHandle(1360, 15, undefined, 'before-sleep')).toEqual({ min: 1375, side: 'before' });
    expect(dialHandle(1360, 15, undefined, null)).toEqual({ min: 1360, side: 'after' });
    expect(dialHandle(1360, 15, undefined, 'after-isha')).toEqual({ min: 1360, side: 'after' });
    expect(dialHandle(1435, 0, 'before', null)).toEqual({ min: 1435, side: 'before' });
    expect(dialHandle(1425, 15, 'before', null).min).toBe(0);
  });
});

describe('buildMagnetPeriods', () => {
  it('orders wake first, prayers & sunlight chronologically from dayDawnMin, and sleep last', () => {
    const earlyPlan = { ...plan, wakeMin: 240, dayStartMin: 240 };
    const windows = resolvePrayerWindows(prayers, profile, 2);
    const order = buildMagnetPeriods(earlyPlan, prayers, windows, sunSessions, 2).map((p) => p.period);
    expect(order[0]).toBe('wake');
    expect(order[order.length - 1]).toBe('sleep');
    expect(order).toEqual([
      'wake', 'fajr', 'sun-morning', 'dhuhr', 'sun-noon', 'asr', 'sun-evening', 'maghrib', 'isha', 'sleep',
    ]);
  });

  it('keeps sleep last even when bedtime is after midnight', () => {
    const windows = resolvePrayerWindows(prayers, profile, 2);
    const order = buildMagnetPeriods({ ...lateNight, wakeMin: 240, dayStartMin: 240 }, prayers, windows, sunSessions, 2).map((p) => p.period);
    expect(order[0]).toBe('wake');
    expect(order[order.length - 1]).toBe('sleep');
  });
});

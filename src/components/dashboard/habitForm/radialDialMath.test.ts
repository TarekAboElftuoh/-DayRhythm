import { describe, expect, it } from 'vitest';
import { getHabitAnchorWindow } from '../../../engines/rhythm/habitAnchors';
import { resolvePinnedSlots } from '../../../engines/rhythm/habitPriority';
import { ISO, linked, plan, prayers, profile } from '../../../engines/rhythm/magnetFixtures.test-helpers';
import {
  dialAnchorAt, EDGE_RELEASE, edgeKey, MAGNET, nearestEdge, nearestMagnet, sleepWakeTicks, type DialEdge, type Magnet,
} from './radialDialMath';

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
});

describe('nearestEdge', () => {
  const edges: DialEdge[] = [
    { period: 'dhuhr', edge: 'before', min: 715 },
    { period: 'dhuhr', edge: 'after', min: 740 },
    { period: 'isha', edge: 'after', min: 1438 },
  ];
  const at = (start: number, held: string | null = null, duration = 30) => {
    const e = nearestEdge(start, duration, edges, held);
    return e ? edgeKey(e) : null;
  };

  it('snaps "before" by the habit end and "after" by its start', () => {
    expect(at(685)).toBe('dhuhr:before');
    expect(at(715)).toBeNull();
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

  it('puts a post-midnight bedtime on the end of the day', () => {
    expect(sleepWakeTicks(lateNight)[1].min).toBe(1440);
  });
});

describe('dialAnchorAt', () => {
  it('maps the hour up to bedtime to before-sleep', () => {
    const at = (min: number) => dialAnchorAt(min, prayers, plan);
    expect([at(1315), at(1320), at(1375), at(1380)]).toEqual(['after-isha', 'before-sleep', 'before-sleep', 'after-isha']);
  });

  it('uses the last hour of the day for a post-midnight bedtime', () => {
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

  it('places a reminder at 23:55 when sleep is after midnight', () => {
    expect(slot(lateNight, true)).toMatchObject({ startMin: 1435, endMin: 1435, blocked: null });
    expect(slot(lateNight, true, 15)).toMatchObject({ startMin: 1425, blocked: null });
  });

  it('keeps a late reminder out of a prayer block', () => {
    const lateIsha = prayers.map((p) => (p.id === 'isha' ? { ...p, adhanMinutes: 1425 } : p));
    const blocked = resolvePinnedSlots({
      habits: [linked('h', 'sleep', 'before', { reminderOnly: true })],
      todayIso: ISO, weekday: 2, prayers: lateIsha, plan: lateNight, profile,
    }).get('h')?.blocked;
    expect(blocked?.kind).toBe('prayer');
  });

  it('leaves timed habits and earlier bedtimes alone', () => {
    expect(slot(lateNight, false)).toMatchObject({ startMin: 1425, endMin: 1440, blocked: null });
    expect(slot(plan, true)).toMatchObject({ startMin: 1380, blocked: null });
  });
});

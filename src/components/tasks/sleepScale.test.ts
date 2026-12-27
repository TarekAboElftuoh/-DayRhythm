import { describe, expect, it } from 'vitest';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { buildSleepScale, shortClockAr, sleepSegments, sleepShare, type SleepSeg } from './sleepScale';

describe('sleepSegments', () => {
  it('uses fallback only when anchors is undefined', () => {
    expect(sleepSegments(undefined)).toEqual([
      { startMin: 0, endMin: 360 },
      { startMin: 1380, endMin: 1440 },
    ]);
    expect(sleepSegments([])).toEqual([]);
    expect(sleepSegments([{ kind: 'prayer', startMin: 720, endMin: 740 }])).toEqual([]);
  });

  it('drops zero-length OUT_OF_DAY anchors, clamps [0, 1440], sorts and merges overlaps', () => {
    const anchors: AnchorLike[] = [
      { kind: 'sleep', startMin: 1440, endMin: 1440 }, // zero-length OUT_OF_DAY
      { kind: 'sleep', startMin: 1380, endMin: 1500 },
      { kind: 'sleep', startMin: -30, endMin: 240 },
      { kind: 'sleep', startMin: 200, endMin: 360 },
      { kind: 'sleep', startMin: 360, endMin: 420 }, // touching
      { kind: 'prayer', startMin: 720, endMin: 740 },
    ];
    expect(sleepSegments(anchors)).toEqual([
      { startMin: 0, endMin: 420 },
      { startMin: 1380, endMin: 1440 },
    ]);
  });
});

describe('sleepShare', () => {
  it('returns 0 for 0 min and clamps within [0.10, 0.18]', () => {
    expect(sleepShare(0)).toBe(0);
    expect(sleepShare(60)).toBe(0.1);
    expect(sleepShare(480)).toBeCloseTo(0.14, 6);
    expect(sleepShare(900)).toBe(0.18);
  });
});

describe('buildSleepScale', () => {
  it('empty segments produce identity scale', () => {
    const scale = buildSleepScale([]);
    expect(scale.seams).toEqual([]);
    expect(scale.wakeMin).toBeNull();
    expect(scale.bedMin).toBeNull();
    expect(scale.minToFrac(0)).toBe(0);
    expect(scale.minToFrac(720)).toBe(0.5);
    expect(scale.minToFrac(1440)).toBe(1);
    expect(scale.fracToMin(1)).toBe(1435);
  });

  it('handles full-day sleep fallback to identity', () => {
    const scale = buildSleepScale([{ startMin: 0, endMin: 1400 }]);
    expect(scale.minToFrac(720)).toBe(0.5);
    expect(scale.fracToMin(0.5)).toBe(720);
  });

  const shapes: Array<{ name: string; segs: SleepSeg[]; wake: number | null; bed: number | null; seams: number[] }> = [
    {
      name: 'split night [0,360] + [1380,1440]',
      segs: [{ startMin: 0, endMin: 360 }, { startMin: 1380, endMin: 1440 }],
      wake: 360,
      bed: 1380,
      seams: [360, 1380],
    },
    {
      name: 'morning-only [0,360]',
      segs: [{ startMin: 0, endMin: 360 }],
      wake: 360,
      bed: null,
      seams: [360],
    },
    {
      name: 'bedtime 01:00 [60,480]',
      segs: [{ startMin: 60, endMin: 480 }],
      wake: 480,
      bed: null,
      seams: [60, 480],
    },
  ];

  it.each(shapes)('$name: endpoints, seams, monotonicity, and round-trip', ({ segs, wake, bed, seams }) => {
    const scale = buildSleepScale(segs);
    expect(scale.wakeMin).toBe(wake);
    expect(scale.bedMin).toBe(bed);
    expect(scale.seams).toEqual(seams);
    expect(scale.minToFrac(0)).toBe(0);
    expect(scale.minToFrac(1440)).toBe(1);
    expect(scale.fracToMin(1)).toBe(1435);

    let prev = -1;
    for (let m = 0; m <= 1440; m += 5) {
      const f = scale.minToFrac(m);
      expect(f).toBeGreaterThan(prev);
      prev = f;
    }

    const inSleep = (m: number) => segs.some((s) => m >= s.startMin && m < s.endMin);
    for (let m = 0; m <= 1435; m += 5) {
      if (!inSleep(m)) expect(scale.fracToMin(scale.minToFrac(m))).toBe(m);
    }
  });

  it('band crossing wake boundary preserves order and positive width', () => {
    const scale = buildSleepScale([{ startMin: 0, endMin: 360 }, { startMin: 1380, endMin: 1440 }]);
    const startF = scale.minToFrac(330);
    const wakeF = scale.minToFrac(360);
    const endF = scale.minToFrac(420);
    expect(startF).toBeLessThan(wakeF);
    expect(wakeF).toBeLessThan(endF);
    expect(endF - startF).toBeGreaterThan(0);
  });
});

describe('shortClockAr', () => {
  it('formats Western digits with compact on-the-hour and minute forms', () => {
    expect(shortClockAr(420)).toBe('7ص');
    expect(shortClockAr(405)).toBe('6:45ص');
    expect(shortClockAr(1380)).toBe('11م');
    expect(shortClockAr(0)).toBe('12ص');
    expect(shortClockAr(720)).toBe('12م');
    expect(shortClockAr(365)).toBe('6:05ص');
  });
});

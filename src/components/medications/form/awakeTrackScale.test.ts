import { describe, expect, it } from 'vitest';
import { createAwakeTrackScale } from './awakeTrackScale';

const wake = 390; // 06:30
const bedtime = 1380; // 23:00

describe('createAwakeTrackScale', () => {
  it.each([
    { wakeMin: wake, bedtimeMin: bedtime, awakeMidpoint: 885, sleepMidpoint: 165 },
    { wakeMin: 480, bedtimeMin: 90, awakeMidpoint: 1005, sleepMidpoint: 285 },
  ])('maps both spans linearly and round-trips the grid ($wakeMin to $bedtimeMin)', ({
    wakeMin, bedtimeMin, awakeMidpoint, sleepMidpoint,
  }) => {
    const scale = createAwakeTrackScale(wakeMin, bedtimeMin);

    expect(scale.sleepStartFrac).toBe(0.84);
    expect(scale.toPos(wakeMin)).toBe(0);
    expect(scale.toPos(bedtimeMin)).toBe(0.84);
    expect(scale.toPos(awakeMidpoint)).toBeCloseTo(0.42);
    expect(scale.toPos(sleepMidpoint)).toBeCloseTo(0.92);
    expect(scale.fromPos(0.84)).toBe(bedtimeMin);

    for (let min = 0; min < 1440; min += 5) {
      expect(scale.fromPos(scale.toPos(min)), `minute ${min}`).toBe(min);
    }
  });

  it('uses the requested awake share', () => {
    const scale = createAwakeTrackScale(wake, bedtime, 0.75);
    expect(scale.sleepStartFrac).toBe(0.75);
    expect(scale.toPos(bedtime)).toBe(0.75);
    expect(scale.fromPos(0.75)).toBe(bedtime);
  });

  it('clamps fractions and wraps both track ends to wake time', () => {
    const scale = createAwakeTrackScale(wake, bedtime);
    expect(scale.fromPos(-0.1)).toBe(wake);
    expect(scale.fromPos(0)).toBe(wake);
    expect(scale.fromPos(1)).toBe(wake);
    expect(scale.fromPos(1.1)).toBe(wake);
    expect(scale.fromPos(scale.toPos(1439))).toBe(0);
  });

  it('rejects schedules or shares with a collapsed span', () => {
    expect(() => createAwakeTrackScale(wake, wake)).toThrow(RangeError);
    expect(() => createAwakeTrackScale(wake, bedtime, 0)).toThrow(RangeError);
    expect(() => createAwakeTrackScale(wake, bedtime, 1)).toThrow(RangeError);
  });

  describe('mapInterval', () => {
    const scale = createAwakeTrackScale(wake, bedtime);

    it.each([
      [600, 630],
      [1370, 1390],
      [1410, 30],
    ])('maps %i to %i as one band', (start, end) => {
      expect(scale.mapInterval(start, end)).toEqual([
        { startFrac: scale.toPos(start), endFrac: scale.toPos(end) },
      ]);
    });

    it('splits a band crossing wake time at the track ends', () => {
      expect(scale.mapInterval(375, 405)).toEqual([
        { startFrac: scale.toPos(375), endFrac: 1 },
        { startFrac: 0, endFrac: scale.toPos(405) },
      ]);
    });

    it('uses the right edge for a band ending at wake time', () => {
      expect(scale.mapInterval(375, wake)).toEqual([
        { startFrac: scale.toPos(375), endFrac: 1 },
      ]);
    });

    it('handles empty and full-day bands', () => {
      expect(scale.mapInterval(wake, wake)).toEqual([]);
      expect(scale.mapInterval(0, 1440)).toEqual([{ startFrac: 0, endFrac: 1 }]);
    });
  });
});

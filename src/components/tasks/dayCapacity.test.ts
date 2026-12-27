import { describe, expect, it } from 'vitest';
import { computeDayCapacity } from './dayCapacity';

describe('computeDayCapacity', () => {
  it('clips free windows to [nowMin, bedtimeMin] and subtracts overlapping placed habits', () => {
    const res = computeDayCapacity({
      freeWindows: [
        { startMin: 540, endMin: 720, durationMin: 180 }, // 09:00..12:00 -> clipped to 10:00..12:00 (120m)
        { startMin: 900, endMin: 1020, durationMin: 120 }, // 15:00..17:00 (120m)
      ],
      placedBlocks: [
        { kind: 'habit', startMin: 660, endMin: 690, durationMin: 30, completed: false }, // overlaps 30m
        { kind: 'task', startMin: 900, endMin: 960, durationMin: 60, completed: false }, // 60m open
        { kind: 'task', startMin: 960, endMin: 990, durationMin: 30, completed: true }, // completed -> 0
      ],
      untimedTodayTasks: [{ durationMin: 30 }, { durationMin: undefined }],
      nowMin: 600, // 10:00
      wakeMin: 360, // 06:00
      bedtimeMin: 1380, // 23:00
      pointTaskMin: 15,
    });
    // free: (120 - 30) + 120 = 210
    // planned: 60 + 30 + 15 = 105
    expect(res).toEqual({ freeMin: 210, plannedMin: 105, overMin: 0, pct: 50, level: 'calm' });
  });

  it('handles wake-relative wrap past midnight and remaining duration of in-progress tasks', () => {
    const res = computeDayCapacity({
      freeWindows: [{ startMin: 1320, endMin: 60, durationMin: 180 }], // 22:00..01:00
      placedBlocks: [
        { kind: 'task', startMin: 1350, endMin: 1410, durationMin: 60, completed: false }, // 22:30..23:30 -> 30m left at 23:00
        { kind: 'task', startMin: 0, endMin: 0, durationMin: 0, completed: false }, // 0-min point task
      ],
      untimedTodayTasks: [],
      nowMin: 1380, // 23:00
      wakeMin: 360, // 06:00
      bedtimeMin: 60, // 01:00 next day
      pointTaskMin: 15,
    });
    // free: 23:00..01:00 = 120m; planned: 30 + 15 = 45m
    expect(res).toEqual({ freeMin: 120, plannedMin: 45, overMin: 0, pct: 38, level: 'calm' });
  });

  it('computes tight and over levels including 0 freeMin with planned work', () => {
    const tight = computeDayCapacity({
      freeWindows: [{ startMin: 600, endMin: 700, durationMin: 100 }],
      placedBlocks: [],
      untimedTodayTasks: [{ durationMin: 90 }],
      nowMin: 600,
      wakeMin: 360,
      bedtimeMin: 1380,
    });
    expect(tight).toEqual({ freeMin: 100, plannedMin: 90, overMin: 0, pct: 90, level: 'tight' });

    const over = computeDayCapacity({
      freeWindows: [],
      placedBlocks: [],
      untimedTodayTasks: [{ durationMin: 20 }],
      nowMin: 600,
      wakeMin: 360,
      bedtimeMin: 1380,
    });
    expect(over).toEqual({ freeMin: 0, plannedMin: 20, overMin: 20, pct: 100, level: 'over' });
  });
});

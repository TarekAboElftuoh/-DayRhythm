import { describe, expect, it } from 'vitest';
import { minutesToTime, scrubIndex, scrubPriority, scrubTime, snapTime, swipeStage, timeToMinutes } from './taskScrub';

describe('scrubPriority', () => {
  it('drag up raises, down lowers, clamped', () => {
    expect(scrubPriority('low', -18)).toBe('medium');
    expect(scrubPriority('low', -40)).toBe('high');
    expect(scrubPriority('medium', 18)).toBe('low');
    expect(scrubPriority('high', -200)).toBe('high');
    expect(scrubPriority('low', 200)).toBe('low');
    expect(scrubPriority('medium', 5)).toBe('medium');
  });
});

describe('scrubIndex (RTL quick dates)', () => {
  it('left drag advances, right drag goes back, clamped', () => {
    expect(scrubIndex(1, -36, 5)).toBe(2);
    expect(scrubIndex(2, 36, 5)).toBe(1);
    expect(scrubIndex(4, -500, 5)).toBe(4);
    expect(scrubIndex(0, 500, 5)).toBe(0);
  });
});

describe('time scrub', () => {
  it('snaps to 15 minutes and clamps to the day', () => {
    expect(snapTime(7)).toBe(0);
    expect(snapTime(8)).toBe(15);
    expect(snapTime(5000)).toBe(1425);
    expect(snapTime(-30)).toBe(0);
    expect(scrubTime(540, 30)).toBe(570);
    expect(scrubTime(540, -15)).toBe(525);
  });
  it('round-trips HH:MM', () => {
    expect(minutesToTime(545)).toBe('09:05');
    expect(timeToMinutes('09:30')).toBe(570);
    expect(timeToMinutes('bad')).toBe(0);
  });
});

describe('swipeStage', () => {
  it('maps physical offset to action stage', () => {
    expect(swipeStage(71)).toBe('done');
    expect(swipeStage(70)).toBe('none');
    expect(swipeStage(-64)).toBe('none');
    expect(swipeStage(-65)).toBe('snooze');
    expect(swipeStage(-135)).toBe('snooze');
    expect(swipeStage(-136)).toBe('delete');
  });
});

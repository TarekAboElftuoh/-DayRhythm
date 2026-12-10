import { describe, expect, it } from 'vitest';
import { MAX_TIME_MIN, dateTrackIndex, minutesToTime, scrubIndex, scrubPriority, scrubTime, snapTime, swipeStage, timeToMinutes } from './taskScrub';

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
  it('snaps to 5 minutes and clamps to the day', () => {
    expect(snapTime(2)).toBe(0);
    expect(snapTime(3)).toBe(5);
    expect(snapTime(542)).toBe(540);
    expect(snapTime(5000)).toBe(1435);
    expect(MAX_TIME_MIN).toBe(1435);
    expect(snapTime(-30)).toBe(0);
    expect(scrubTime(540, 14)).toBe(550);
    expect(scrubTime(540, -7)).toBe(535);
    expect(scrubTime(540, 3)).toBe(540);
    expect(scrubTime(1430, 700)).toBe(1435);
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

describe('dateTrackIndex', () => {
  const dates = ['', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-17'];

  it('selects the quick pill, "no date" included', () => {
    expect(dateTrackIndex(dates, '')).toEqual({ index: 0, customLabel: null });
    expect(dateTrackIndex(dates, '2026-12-11')).toEqual({ index: 2, customLabel: null });
  });

  it('gives a non-quick date its own MM-DD chip and no pill', () => {
    expect(dateTrackIndex(dates, '2026-12-25')).toEqual({ index: -1, customLabel: '12-25' });
  });
});

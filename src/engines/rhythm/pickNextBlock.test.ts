import { describe, it, expect } from 'vitest';
import type { ScheduleBlock } from '../../types/dayrhythm';
import { pickNextBlock } from './pickNextBlock';

const block = (id: string, startMin: number, patch: Partial<ScheduleBlock> = {}): ScheduleBlock =>
  ({ id, startMin, durationMin: 30, ...patch }) as ScheduleBlock;
const allDay = block('allday', 0, { isAllDay: true, durationMin: 1440 });

describe('pickNextBlock', () => {
  it('prefers a timed item over an all-day event', () => {
    expect(pickNextBlock([allDay, block('meeting', 600)], [], 500)?.id).toBe('meeting');
    expect(pickNextBlock([allDay], [block('habit', 700)], 500)?.id).toBe('habit');
  });

  it('lets an earlier habit win and a later one lose', () => {
    expect(pickNextBlock([block('meeting', 600)], [block('habit', 540)], 500)?.id).toBe('habit');
    expect(pickNextBlock([block('meeting', 600)], [block('habit', 660)], 500)?.id).toBe('meeting');
  });

  it('falls back to the all-day event when nothing timed remains', () => {
    expect(pickNextBlock([allDay], [block('past', 300)], 500)?.id).toBe('allday');
  });

  it('returns null when nothing is left', () => {
    expect(pickNextBlock([], [block('past', 300)], 500)).toBeNull();
  });
});

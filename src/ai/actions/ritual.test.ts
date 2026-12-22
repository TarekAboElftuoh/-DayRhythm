import { describe, expect, it, vi } from 'vitest';
import type { PeriodicRitualStatus } from '../../types/dayrhythm';
import { executeRitualActions } from './ritual';

const deps = () => ({
  rituals: () => [{ id: 'room_weekly' }] as PeriodicRitualStatus[], complete: vi.fn(), postpone: vi.fn(),
});

describe('ritual actions', () => {
  it('routes mark_done and postpone', () => {
    const d = deps();
    executeRitualActions([{ operation: 'mark_done', ritualId: 'room_weekly' }, { operation: 'postpone', ritualId: 'room_weekly', days: 3 }], d);
    expect(d.complete).toHaveBeenCalledWith('room_weekly');
    expect(d.postpone).toHaveBeenCalledWith('room_weekly', 3);
  });
  it('writes nothing for bad input', () => {
    const d = deps();
    for (const bad of [{ operation: 'postpone', ritualId: 'room_weekly', days: 31 }, { operation: 'mark_done', ritualId: 'pc_biweekly' }]) {
      expect(() => executeRitualActions([{ operation: 'mark_done', ritualId: 'room_weekly' }, bad], d)).toThrow();
    }
    expect(d.complete).not.toHaveBeenCalled();
  });
});

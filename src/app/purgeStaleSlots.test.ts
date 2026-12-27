import { describe, expect, it, vi } from 'vitest';
import { dismissDecision } from './alertMatch';
import { purgeStaleSlots } from './purgeStaleSlots';
import { cancelSnoozeTimersForTarget } from './alertSnoozeTimers';
import { removeQueuedAlerts } from './alertQueue';

vi.mock('./alertSnoozeTimers', () => ({ cancelSnoozeTimersForTarget: vi.fn() }));
vi.mock('./alertQueue', () => ({ removeQueuedAlerts: vi.fn() }));
vi.mock('../utils/deviceHelpers', () => ({ closeNativeCard: vi.fn() }));

describe('stale alarm slots', () => {
  it('purges the replaced event/task only and matches the old active occurrence', () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    const timers = { current: [] };
    try {
      purgeStaleSlots({
        event_block_id: 'event_2026-01-01_block_id_600',
        daytask_task_id: 'daytask_2026-01-01_task_id_605',
        daytask_kept: 'daytask_2026-01-01_kept_610',
      }, {
        event_block_id: 'event_2026-01-01_block_id_660',
        daytask_kept: 'daytask_2026-01-01_kept_610',
      }, '2026-01-01', timers);
      expect(cancelSnoozeTimersForTarget).toHaveBeenCalledTimes(2);
      expect(cancelSnoozeTimersForTarget).toHaveBeenCalledWith({ blockId: 'block_id' }, timers);
      expect(cancelSnoozeTimersForTarget).toHaveBeenCalledWith({ dayTaskId: 'task_id' }, timers);
      expect(removeQueuedAlerts).toHaveBeenCalledTimes(2);

      const { detail } = dispatchEvent.mock.calls[1][0];
      const card = { id: 'card', createdAtMs: 1, dayTaskId: 'task_id' };
      expect(dismissDecision(card, detail)).toBe('close');
      expect(dismissDecision({ ...card, occurrenceKey: 'daytask_task_id_2026-01-01_605' }, detail)).toBe('close');
      expect(dismissDecision({ ...card, occurrenceKey: 'daytask_task_id_2026-01-01_660' }, detail)).toBe('ignore');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

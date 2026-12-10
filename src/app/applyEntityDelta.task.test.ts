import { describe, expect, it, vi } from 'vitest';

const applyRemoteDayTask = vi.fn((..._args: unknown[]) => true);
vi.mock('../components/dashboard/dayTaskBus', () => ({
  TASK_SIGNAL_ID: 'sync_signal',
  applyRemoteDayTask: (...args: unknown[]) => applyRemoteDayTask(...args),
}));

import { applyEntityDelta, type EntityDeltaCtx } from './applyEntityDelta';

/** The task branch only reads onWorkspaceSignal; the rest of the ctx is never touched. */
function makeCtx() {
  const ctx: Pick<EntityDeltaCtx, 'onWorkspaceSignal' | 'applySetting'> = {
    onWorkspaceSignal: vi.fn(),
    applySetting: vi.fn(),
  };
  return ctx as EntityDeltaCtx;
}

describe('applyEntityDelta task routing', () => {
  it('routes task:sync_signal to the Google Tasks refresh signal only', () => {
    const ctx = makeCtx();
    expect(applyEntityDelta('task:sync_signal', { clientId: 'x' }, false, ctx)).toBe(true);
    expect(ctx.onWorkspaceSignal).toHaveBeenCalledWith({ scope: 'tasks', clientId: 'x' });
    expect(applyRemoteDayTask).not.toHaveBeenCalled();
  });

  it('routes every other task id to the DayTask bus', () => {
    const ctx = makeCtx();
    const payload = { id: 't_1', title: 'x', updatedAtMs: 5 };
    expect(applyEntityDelta('task:t_1', payload, false, ctx)).toBe(true);
    expect(applyEntityDelta('task:t_2', {}, true, ctx)).toBe(true);
    expect(applyRemoteDayTask).toHaveBeenNthCalledWith(1, 't_1', payload, false);
    expect(applyRemoteDayTask).toHaveBeenNthCalledWith(2, 't_2', {}, true);
    expect(ctx.onWorkspaceSignal).not.toHaveBeenCalled();
  });
});

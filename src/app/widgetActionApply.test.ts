import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayTask } from '../types/dayrhythm';
import { drainPendingWidgetActions, isPendingWidgetAction } from './widgetActionApply';

const TODAY = '2026-06-15';
const storage = new Map<string, string>();

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => { storage.set(k, v); },
      removeItem: (k: string) => { storage.delete(k); },
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('widgetActionApply add_task & validation', () => {
  it('accepts valid add_task (1..200 chars, finite timestampMs) and rejects nulls/bounds', () => {
    expect(isPendingWidgetAction({ actionId: 'q1', kind: 'add_task', title: 'شراء خبز', timestampMs: 1700000000000 })).toBe(true);
    expect(isPendingWidgetAction({ actionId: 'q2', kind: 'add_task', title: 'a'.repeat(200), timestampMs: 1 })).toBe(true);

    expect(isPendingWidgetAction(null)).toBe(false);
    expect(isPendingWidgetAction({ actionId: 'q3', kind: 'add_task', title: null, timestampMs: 1 })).toBe(false);
    expect(isPendingWidgetAction({ actionId: 'q4', kind: 'add_task', title: '   ', timestampMs: 1 })).toBe(false);
    expect(isPendingWidgetAction({ actionId: 'q5', kind: 'add_task', title: 'a'.repeat(201), timestampMs: 1 })).toBe(false);
    expect(isPendingWidgetAction({ actionId: 'q6', kind: 'add_task', title: 'valid', timestampMs: null })).toBe(false);
    expect(isPendingWidgetAction({ actionId: 'q7', kind: 'add_task', title: 'valid' })).toBe(false);
    expect(isPendingWidgetAction({ actionId: 'q8', kind: 'toggle_task', taskId: null, completed: true })).toBe(false);
  });

  it('drains add_task via upsertTask with bundled emoji and deduplicates replays', () => {
    const created: DayTask[] = [];
    const ackWidgetAction = vi.fn();
    const queue = JSON.stringify([
      null,
      { actionId: 'bad', kind: 'add_task', title: '', timestampMs: 1000 },
      { actionId: 'add-1', kind: 'add_task', title: '  مكالمة الطبيب  ', timestampMs: 1700000005000 },
    ]);

    const res1 = drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => queue, ackWidgetAction },
      tasks: created,
      patchTask: vi.fn(),
      upsertTask: (t) => created.push(t),
      habits: [],
      toggleHabitToday: vi.fn(),
      todayIso: TODAY,
    });

    expect(res1).toEqual({ drained: 1, applied: 1 });
    expect(created).toHaveLength(1);
    expect(created[0].title).toBe('مكالمة الطبيب');
    expect(created[0].scheduledDate).toBe(TODAY);
    expect(created[0].createdAt).toBe(1700000005000);
    expect(created[0].emoji).toBe('🩺');
    expect(ackWidgetAction).toHaveBeenCalledWith('add-1');

    const res2 = drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => queue, ackWidgetAction },
      tasks: created,
      patchTask: vi.fn(),
      upsertTask: (t) => created.push(t),
      habits: [],
      toggleHabitToday: vi.fn(),
      todayIso: TODAY,
    });
    expect(res2).toEqual({ drained: 0, applied: 0 });
    expect(created).toHaveLength(1);
  });
});

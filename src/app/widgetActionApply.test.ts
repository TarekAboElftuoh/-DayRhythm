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

  it('routes Wave 2 capture_task, water_add, med_confirm, focus_toggle, quiet_toggle idempotently and never writes storage on empty queue', () => {
    const empty = drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => '[]', ackWidgetAction: vi.fn() },
      tasks: [], patchTask: vi.fn(), habits: [], toggleHabitToday: vi.fn(), todayIso: TODAY,
    });
    expect(empty).toEqual({ drained: 0, applied: 0 });
    expect(storage.size).toBe(0);

    const created: DayTask[] = [];
    const logWaterCup = vi.fn(() => true);
    const confirmMedication = vi.fn(() => true);
    const toggleFocus = vi.fn(() => true);
    const toggleQuiet = vi.fn(() => true);
    const ackWidgetAction = vi.fn();
    const queue = JSON.stringify([
      { actionId: 'cap-1', kind: 'capture_task', text: '  https://example.com مراجعة  ', source: 'share', priority: 'high', timestampMs: 1700000010000 },
      { actionId: 'cap-bad', kind: 'capture_task', text: 'x'.repeat(201), source: 'share', timestampMs: 1700000010001 },
      { actionId: 'wat-1', kind: 'water_add', source: 'qs_tile', cups: 1, timestampMs: 1700000010002 },
      { actionId: 'med-1', kind: 'med_confirm', source: 'widget', medicationId: 'm1', doseTime24: '08:00', timestampMs: 1700000010003 },
      { actionId: 'foc-1', kind: 'focus_toggle', source: 'shortcut', timestampMs: 1700000010004 },
      { actionId: 'qui-1', kind: 'quiet_toggle', source: 'qs_tile', enabled: true, minutes: 30, timestampMs: 1700000010005 },
    ]);
    const deps = {
      bridge: { consumePendingWidgetActions: () => queue, ackWidgetAction },
      tasks: created, patchTask: vi.fn(), upsertTask: (t: DayTask) => created.push(t),
      habits: [], toggleHabitToday: vi.fn(), todayIso: TODAY,
      logWaterCup, confirmMedication, toggleFocus, toggleQuiet,
    };
    expect(drainPendingWidgetActions(deps)).toEqual({ drained: 5, applied: 5 });
    expect(created[0].title).toBe('https://example.com مراجعة');
    expect(created[0].priority).toBe('high');
    expect(logWaterCup).toHaveBeenCalledWith(expect.objectContaining({ waterOpId: 'wat-1', source: 'qs_tile' }));
    expect(confirmMedication).toHaveBeenCalledWith(expect.objectContaining({ medicationId: 'm1', doseTime24: '08:00' }));
    expect(toggleFocus).toHaveBeenCalledTimes(1);
    expect(toggleQuiet).toHaveBeenCalledWith({ enabled: true, minutes: 30, atMs: 1700000010005 });
    expect(drainPendingWidgetActions(deps)).toEqual({ drained: 0, applied: 0 });
  });

  it('never acknowledges Wave 2 actions before applying them when handlers are missing or return false', () => {
    const ackWidgetAction = vi.fn();
    const queue = JSON.stringify([
      { actionId: 'w_defer', kind: 'water_add', source: 'widget', timestampMs: 1_700_000_001_000 },
      { actionId: 'm_defer', kind: 'med_confirm', source: 'widget', medicationId: 'm1', timestampMs: 1_700_000_001_001 },
      { actionId: 'f_defer', kind: 'focus_toggle', source: 'shortcut', timestampMs: 1_700_000_001_002 },
      { actionId: 'q_defer', kind: 'quiet_toggle', source: 'qs_tile', enabled: true, timestampMs: 1_700_000_001_003 },
      { actionId: 'c_defer', kind: 'capture_task', text: 'مهمة', source: 'overlay', timestampMs: 1_700_000_001_004 },
    ]);
    const res = drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => queue, ackWidgetAction },
      tasks: [], patchTask: vi.fn(), habits: [], toggleHabitToday: vi.fn(), todayIso: TODAY,
      logWaterCup: () => false,
    });
    expect(res).toEqual({ drained: 0, applied: 0 });
    expect(ackWidgetAction).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
  });

  it('preserves priority & durationMinutes on add_task and capture_task while keeping plain titles backward-compatible', () => {
    const created: DayTask[] = [];
    const ackWidgetAction = vi.fn();
    const queue = JSON.stringify([
      { actionId: 'a_meta', kind: 'add_task', title: 'تحضير العرض', priority: 'high', durationMinutes: 45, timestampMs: 1_700_000_002_000 },
      { actionId: 'c_meta', kind: 'capture_task', text: 'مراجعة التصميم', source: 'overlay', priority: 'low', durationMinutes: 30, timestampMs: 1_700_000_002_001 },
      { actionId: 'a_plain', kind: 'add_task', title: 'شراء قهوة', timestampMs: 1_700_000_002_002 },
    ]);
    const res = drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => queue, ackWidgetAction },
      tasks: created, patchTask: vi.fn(), upsertTask: (t) => created.push(t),
      habits: [], toggleHabitToday: vi.fn(), todayIso: TODAY,
    });
    expect(res).toEqual({ drained: 3, applied: 3 });
    expect(created[0]).toMatchObject({ title: 'تحضير العرض', priority: 'high', durationMin: 45 });
    expect(created[1]).toMatchObject({ title: 'مراجعة التصميم', priority: 'low', durationMin: 30 });
    expect(created[2]).toMatchObject({ title: 'شراء قهوة', priority: 'medium' });
    expect(created[2].durationMin).toBeUndefined();
  });

  it('enforces 1B2 early-tap med_confirm rule: blocks silent logging before earliestSafeDoseAtMs and logs immediately when safe or absent', () => {
    const confirmMedication = vi.fn((_opts: { medicationId?: string; tappedAtMs: number }) => true);
    const requireEarlyDoseConfirm = vi.fn(() => true);
    const ackWidgetAction = vi.fn();
    const queue = JSON.stringify([
      {
        actionId: 'med_early', kind: 'med_confirm', source: 'widget', medicationId: 'm1', doseTime24: '14:00',
        occurrenceKey: 'med_m1_2026-06-15_840', tappedAtMs: 1000, earliestSafeDoseAtMs: 5000, timestampMs: 1000,
      },
      {
        actionId: 'med_no_guard', kind: 'med_confirm', source: 'widget', medicationId: 'm2', doseTime24: '08:00',
        tappedAtMs: 2000, timestampMs: 2000,
      },
      {
        actionId: 'med_zero_guard', kind: 'med_confirm', source: 'shortcut', medicationId: 'm3', doseTime24: '10:00',
        tappedAtMs: 3000, earliestSafeDoseAtMs: 0, timestampMs: 3000,
      },
      {
        actionId: 'med_safe', kind: 'med_confirm', source: 'widget', medicationId: 'm4', doseTime24: '16:00',
        tappedAtMs: 6000, earliestSafeDoseAtMs: 5000, timestampMs: 6000,
      },
    ]);
    const res = drainPendingWidgetActions({
      bridge: { consumePendingWidgetActions: () => queue, ackWidgetAction },
      tasks: [], patchTask: vi.fn(), habits: [], toggleHabitToday: vi.fn(), todayIso: TODAY,
      confirmMedication, requireEarlyDoseConfirm,
    });
    expect(res).toEqual({ drained: 4, applied: 3 });
    expect(requireEarlyDoseConfirm).toHaveBeenCalledTimes(1);
    expect(requireEarlyDoseConfirm).toHaveBeenCalledWith(expect.objectContaining({
      actionId: 'med_early', medicationId: 'm1', tappedAtMs: 1000, earliestSafeDoseAtMs: 5000,
    }));
    expect(confirmMedication).toHaveBeenCalledTimes(3);
    expect(confirmMedication.mock.calls.map((c) => [c[0].medicationId, c[0].tappedAtMs])).toEqual([
      ['m2', 2000], ['m3', 3000], ['m4', 6000],
    ]);
    expect(ackWidgetAction).toHaveBeenCalledTimes(4);
  });
});

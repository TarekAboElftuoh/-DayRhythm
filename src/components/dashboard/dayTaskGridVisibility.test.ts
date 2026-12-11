import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { applySpircTaskDelta, mergeBackupTasks, mergeFirestoreSnapshot } from './dayTaskLww';
import { migrateDayTask, toDoc, toSpircPayload } from './dayTaskModel';
import { spawnNextInstance } from './dayTaskRecurrence';

const baseRaw = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 't1',
  title: 'فحص الضغط',
  completed: false,
  listId: 'عام',
  priority: 'medium',
  subtasks: [],
  createdAt: 1000,
  updatedAtMs: 2000,
  scheduledDate: '2026-12-11',
  scheduledTime: '10:00',
  ...extra,
});

const makeTask = (extra: Partial<DayTask> = {}): DayTask => ({
  id: 't1',
  title: 'فحص الضغط',
  completed: false,
  listId: 'عام',
  priority: 'medium',
  subtasks: [],
  createdAt: 1000,
  updatedAtMs: 2000,
  scheduledDate: '2026-12-11',
  scheduledTime: '10:00',
  ...extra,
});

describe('gridVisibility migration & serialization', () => {
  it('keeps only system and hidden, dropping grid and invalid values', () => {
    expect(migrateDayTask(baseRaw({ gridVisibility: 'system' }), 't1').gridVisibility).toBe('system');
    expect(migrateDayTask(baseRaw({ gridVisibility: 'hidden' }), 't1').gridVisibility).toBe('hidden');
    for (const bad of ['grid', 'GRID', 'SYSTEM', '', 1, null, true, undefined]) {
      const m = migrateDayTask(baseRaw({ gridVisibility: bad }), 't1');
      expect(m.gridVisibility).toBeUndefined();
      expect('gridVisibility' in m).toBe(false);
    }
  });

  it('keeps legacy docs byte-identical through migrateDayTask -> toDoc', () => {
    const legacyDoc = baseRaw({ dueDate: '2026-12-11', notes: 'ملاحظة', emoji: '🩺' });
    const roundTripped = toDoc(migrateDayTask(legacyDoc, 't1'));
    expect(roundTripped).toEqual(legacyDoc);
    expect('gridVisibility' in roundTripped).toBe(false);
  });

  it('writes gridVisibility in toDoc and toSpircPayload only when system or hidden', () => {
    expect(toDoc(makeTask({ gridVisibility: 'system' })).gridVisibility).toBe('system');
    expect(toDoc(makeTask({ gridVisibility: 'hidden' })).gridVisibility).toBe('hidden');
    expect('gridVisibility' in toDoc(makeTask())).toBe(false);
    expect(toSpircPayload(makeTask({ gridVisibility: 'hidden' })).gridVisibility).toBe('hidden');
  });
});

describe('gridVisibility sync & backup LWW preservation', () => {
  const NOW = 10_000;

  it('preserves gridVisibility across Spirc delta updates', () => {
    const local = [makeTask({ updatedAtMs: 2000 })];
    const incoming = toSpircPayload(makeTask({ updatedAtMs: 3000, gridVisibility: 'system' }));
    const next = applySpircTaskDelta(local, 't1', incoming, false, NOW);
    expect(next?.[0].gridVisibility).toBe('system');

    const cleared = toSpircPayload(makeTask({ updatedAtMs: 4000 }));
    const afterClear = applySpircTaskDelta(next!, 't1', cleared, false, NOW);
    expect(afterClear?.[0].gridVisibility).toBeUndefined();
    expect('gridVisibility' in afterClear![0]).toBe(false);
  });

  it('preserves gridVisibility across Firestore snapshot merge', () => {
    const local = [makeTask({ updatedAtMs: 2000, gridVisibility: 'system' })];
    const remoteNewer = [{ id: 't1', data: toDoc(makeTask({ updatedAtMs: 3000, gridVisibility: 'hidden' })) }];
    const merged = mergeFirestoreSnapshot(local, remoteNewer, NOW);
    expect(merged.nextAll[0].gridVisibility).toBe('hidden');

    const remoteOlder = [{ id: 't1', data: toDoc(makeTask({ updatedAtMs: 1500 })) }];
    const keptLocal = mergeFirestoreSnapshot(local, remoteOlder, NOW);
    expect(keptLocal.nextAll[0].gridVisibility).toBe('system');
  });

  it('preserves gridVisibility across backup merge', () => {
    const local = [makeTask({ updatedAtMs: 1000 })];
    const backupRow = toSpircPayload(makeTask({ id: 't2', updatedAtMs: 5000, gridVisibility: 'hidden' }));
    const res = mergeBackupTasks(local, [backupRow], [], [], NOW);
    expect(res.nextAll.find((t) => t.id === 't2')?.gridVisibility).toBe('hidden');
    expect(res.changedLive[0].gridVisibility).toBe('hidden');
  });
});

describe('gridVisibility recurrence spawn', () => {
  it('copies gridVisibility to the next recurring instance when set', () => {
    const done = makeTask({
      completed: true,
      completedAt: 5000,
      gridVisibility: 'system',
      recurrence: { freq: 'daily', interval: 1 },
    });
    const next = spawnNextInstance(done, [done], '2026-12-11', 6000);
    expect(next?.gridVisibility).toBe('system');
  });

  it('omits gridVisibility on next recurring instance when absent on parent', () => {
    const done = makeTask({
      completed: true,
      completedAt: 5000,
      recurrence: { freq: 'daily', interval: 1 },
    });
    const next = spawnNextInstance(done, [done], '2026-12-11', 6000);
    expect(next).not.toBeNull();
    expect('gridVisibility' in next!).toBe(false);
  });
});

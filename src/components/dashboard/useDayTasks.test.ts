import { describe, expect, it, vi } from 'vitest';

vi.mock('../../firebase/core', () => ({ auth: { currentUser: null }, db: {} }));
vi.mock('firebase/auth', () => ({ onAuthStateChanged: () => () => undefined }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), deleteDoc: vi.fn(), doc: vi.fn(), onSnapshot: vi.fn(), setDoc: vi.fn(),
}));

import { applyRemoveList, applyRenameList, applyTaskPatchesBatch, countOpenTasks, insertTask, type DayTask } from './useDayTasks';

const mk = (id: string, listId: string, completed = false): DayTask => ({
  id, title: id, completed, listId, priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1,
});

describe('countOpenTasks', () => {
  it('counts only open DayTasks (badge/header parity)', () => {
    expect(countOpenTasks([mk('a', 'عام'), mk('b', 'شغل', true), mk('c', 'بيت')])).toBe(2);
    expect(countOpenTasks([])).toBe(0);
  });
});

describe('list rename / remove', () => {
  const tasks = [mk('a', 'سفر'), mk('b', 'شغل'), mk('c', 'سفر')];
  it('renames a custom list and its tasks', () => {
    const r = applyRenameList(['سفر'], tasks, 'سفر', 'رحلات');
    expect(r?.customLists).toEqual(['رحلات']);
    expect(r?.tasks.map((t) => t.listId)).toEqual(['رحلات', 'شغل', 'رحلات']);
  });
  it('rejects default, duplicate and empty renames', () => {
    expect(applyRenameList(['سفر'], tasks, 'عام', 'x')).toBeNull();
    expect(applyRenameList(['سفر', 'شغل'], tasks, 'سفر', 'شغل')).toBeNull();
    expect(applyRenameList(['سفر'], tasks, 'سفر', '  ')).toBeNull();
  });
  it('moves tasks to عام on delete and keeps defaults undeletable', () => {
    const r = applyRemoveList(['سفر'], tasks, 'سفر');
    expect(r?.customLists).toEqual([]);
    expect(r?.tasks.map((t) => t.listId)).toEqual(['عام', 'شغل', 'عام']);
    expect(applyRemoveList(['سفر'], tasks, 'عام')).toBeNull();
  });
});

describe('undo restore', () => {
  it('re-inserts a deleted task and is idempotent', () => {
    const t = mk('a', 'عام');
    const after = insertTask([mk('b', 'عام')], t);
    expect(after.map((x) => x.id)).toEqual(['a', 'b']);
    expect(insertTask(after, t)).toHaveLength(2);
  });

  it('applyTaskPatchesBatch atomically patches live tasks and skips tombstones', () => {
    const live = { ...mk('a', 'عام'), scheduledDate: '2026-04-12', scheduledTime: '10:00' };
    const dead = { ...mk('b', 'عام'), deleted: true as const };
    const { nextAll, changed } = applyTaskPatchesBatch(
      [live, dead],
      [{ id: 'a', changes: { scheduledTime: '10:15' } }, { id: 'b', changes: { scheduledTime: '11:00' } }],
      5000,
    );
    expect(changed).toHaveLength(1);
    expect(nextAll[0]).toMatchObject({ id: 'a', scheduledTime: '10:15', updatedAtMs: 5000 });
    expect(nextAll[1].scheduledTime).toBeUndefined();
  });
});

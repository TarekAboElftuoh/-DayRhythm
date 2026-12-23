import { describe, expect, it } from 'vitest';
import type { DayTask } from '../types/rhythm/dayTask';
import { planDayTaskActions, resolveDayTaskTargets } from './dayTaskActions';

const now = 200;
const task: DayTask = {
  id: 'task-1', title: 'شراء الحليب', listId: 'مشتريات', completed: false,
  priority: 'high', subtasks: [{ id: 'sub-1', title: 'لتر واحد', done: true }],
  emoji: '🥛', dueDate: '2026-12-11', scheduledDate: '2026-12-11', createdAt: 100, updatedAtMs: 110,
};

describe('planDayTaskActions', () => {
  it.each(['@default', '', undefined])('creates in the default list for %s', (taskListId) => {
    const { writes, results } = planDayTaskActions([
      { operation: 'create', title: 'قراءة', taskListId, notes: 'كتاب', dueDateIso: '2026-12-10' },
    ], [], now);
    expect(writes).toEqual([{ kind: 'upsert', task: {
      id: expect.stringMatching(/^t_/), title: 'قراءة', notes: 'كتاب', listId: 'عام',
      dueDate: '2026-12-10', scheduledDate: '2026-12-10', completed: false, priority: 'medium',
      subtasks: [], createdAt: now, updatedAtMs: now,
    } }]);
    expect(results).toEqual([{
      id: expect.any(String), title: 'قراءة', operation: 'create', status: 'created', taskListId: 'عام',
    }]);
  });

  it('updates title, clears notes, and moves the schedule but not the deadline', () => {
    const { writes } = planDayTaskActions([
      { operation: 'update', taskId: task.id, title: 'شراء الخبز', notes: '', dueDateIso: '2026-12-12' },
    ], [task], now);
    expect(writes).toEqual([{ kind: 'patch', id: task.id, changes: {
      title: 'شراء الخبز', notes: '', scheduledDate: '2026-12-12',
    } }]);
    expect(writes[0]).not.toHaveProperty('changes.dueDate');
  });

  it('seeds a missing deadline when a date is first given', () => {
    const { writes } = planDayTaskActions([
      { operation: 'update', taskId: task.id, title: task.title, dueDateIso: '2026-12-12' },
    ], [{ ...task, dueDate: undefined, scheduledDate: undefined }], now);
    expect(writes).toEqual([{ kind: 'patch', id: task.id, changes: {
      title: task.title, scheduledDate: '2026-12-12', dueDate: '2026-12-12',
    } }]);
  });

  it.each([['البيت', 'البيت'], ['@default', 'عام']])('moves a task to %s on update', (taskListId, listId) => {
    const { writes, results } = planDayTaskActions([
      { operation: 'update', taskId: task.id, title: task.title, taskListId },
    ], [task], now);
    expect(writes).toEqual([{ kind: 'patch', id: task.id, changes: { title: task.title, listId } }]);
    expect(results[0]).toMatchObject({ taskListId: listId, status: 'updated' });
  });

  it('sets completedAt on completion and clears it on reopen', () => {
    const { writes, results } = planDayTaskActions([
      { operation: 'complete', taskId: task.id, title: task.title },
      { operation: 'reopen', taskId: task.id, title: task.title },
    ], [task], now);
    expect(writes).toStrictEqual([
      { kind: 'patch', id: task.id, changes: { completed: true, completedAt: now } },
      { kind: 'patch', id: task.id, changes: { completed: false, completedAt: undefined } },
    ]);
    expect(results.map((result) => result.status)).toEqual(['completed', 'reopened']);
  });

  it('restores the same task and metadata from a delete snapshot', () => {
    const { writes, deletedSnapshots } = planDayTaskActions([
      { operation: 'delete', taskId: task.id, title: task.title },
    ], [task], now);
    expect(writes).toEqual([{ kind: 'remove', id: task.id }]);
    expect(deletedSnapshots).toEqual([{
      opId: expect.any(String), kind: 'task', title: task.title, taskListId: task.listId,
      dueDateIso: task.scheduledDate, dayTask: task, deletedAtMs: now,
    }]);
    const restored = planDayTaskActions([
      { operation: 'create', title: task.title, restore: deletedSnapshots[0].dayTask },
    ], [], now + 1);
    expect(restored.writes).toEqual([{ kind: 'upsert', task: { ...task, updatedAtMs: now + 1 } }]);
  });
});

describe('resolveDayTaskTargets', () => {
  const duplicate = { ...task, id: 'task-2', listId: 'بيت' };

  it('prefers the ID and falls back to one exact title after whitespace normalization', () => {
    expect(resolveDayTaskTargets([duplicate, task], { operation: 'delete', taskId: task.id, title: task.title })).toBe(task);
    expect(resolveDayTaskTargets([task], { operation: 'complete', taskId: 'missing', title: ' شراء   الحليب ' })).toBe(task);
  });

  it('reports missing and ambiguous matches in Arabic', () => {
    expect(() => resolveDayTaskTargets([task], { operation: 'delete', title: 'شراء' }))
      .toThrow('لم أجد مهمة باسم «شراء» — حدّث المهام وأعد المحاولة');
    expect(() => resolveDayTaskTargets([task, duplicate], { operation: 'delete', title: task.title }))
      .toThrow('توجد عدة مهام باسم «شراء الحليب» — حدّد المهمة المطلوبة');
  });
});

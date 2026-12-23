import { describe, expect, it } from 'vitest';
import type { DayTask } from '../types/rhythm/dayTask';
import { toWireTask } from './wireTask';

const task: DayTask = {
  id: 'task-1', title: 'قراءة', listId: 'عام', completed: false,
  priority: 'high', subtasks: [], createdAt: 1, updatedAtMs: 2,
};

describe('toWireTask', () => {
  it('emits the Gemini wire fields and prefers the scheduled date', () => {
    expect(toWireTask({ ...task, completed: true, scheduledDate: '2026-12-10', dueDate: '2026-12-11' })).toEqual({
      id: 'task-1', title: 'قراءة', status: 'completed', taskListId: 'عام', taskListTitle: 'عام', due: '2026-12-10', priority: 'high', deadline: '2026-12-11',
    });
  });

  it('uses the due date for an open task and leaves undated tasks undated', () => {
    expect(toWireTask({ ...task, dueDate: '2026-12-11' })).toMatchObject({
      status: 'needsAction', due: '2026-12-11',
    });
    expect(toWireTask(task).due).toBeUndefined();
  });
});

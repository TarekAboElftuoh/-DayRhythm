import { describe, expect, it } from 'vitest';
import type { DayTask } from '../types/rhythm/dayTask';
import { taskRichFields } from './dayTaskActionFields';
import { planDayTaskActions } from './dayTaskActions';

const task: DayTask = {
  id: 't', title: 'مذاكرة', listId: 'عام', completed: false, priority: 'high', createdAt: 1, updatedAtMs: 1,
  subtasks: [{ id: 's1', title: 'فصل 1', done: true, completedAt: 5 }], scheduledTime: '10:00',
};

describe('taskRichFields', () => {
  it('changes nothing for absent fields', () => {
    expect(taskRichFields({ operation: 'update', title: 'مذاكرة' }, 9, task)).toEqual({});
    const { writes } = planDayTaskActions([{ operation: 'update', taskId: 't', title: 'مذاكرة' }], [task], 9);
    expect(writes).toEqual([{ kind: 'patch', id: 't', changes: { title: 'مذاكرة' } }]);
  });
  it('keeps done subtasks, and an anchor replaces the clock time', () => {
    const out = taskRichFields({
      operation: 'update', title: 'x', subtasks: [{ title: 'فصل 1' }, { title: 'فصل 2' }],
      prayerAnchor: { ref: 'asr', edge: 'after', offsetMin: 10 },
    }, 9, task);
    expect(out.subtasks?.[0]).toEqual(task.subtasks[0]);
    expect(out.subtasks?.[1].done).toBe(false);
    expect(out.subtasks?.[1].id).toBeTruthy();
    expect(out.scheduledTime).toBeUndefined();
    expect('scheduledTime' in out).toBe(true);
  });
  it('adds a subtask without dropping the others, and replaces only with clear', () => {
    const add = { operation: 'update', title: 'x', subtasks: [{ title: 'جديد' }] } as const;
    expect(taskRichFields({ ...add, subtasks: [...add.subtasks] }, 9, task).subtasks?.map((s) => s.title)).toEqual(['فصل 1', 'جديد']);
    expect(taskRichFields({ ...add, subtasks: [...add.subtasks], clear: ['subtasks'] }, 9, task).subtasks?.map((s) => s.title)).toEqual(['جديد']);
  });
  it('dates a timed task and revives a rolled-over one', () => {
    const out = taskRichFields({ operation: 'update', title: 'x', scheduledTime: '09:00' }, Date.parse('2026-12-22T10:00:00Z'), { ...task, rolledOver: true });
    expect(out.scheduledDate).toBe('2026-12-22');
    expect('rolledOver' in out && out.rolledOver === undefined).toBe(true);
  });
  it('removes only what clear lists', () => {
    expect(taskRichFields({ operation: 'update', title: 'x', clear: ['subtasks'] }, 9, task)).toEqual({ subtasks: [] });
  });
  it('rejects bad values before any write', () => {
    for (const bad of [{ scheduledTime: '25:00' }, { scheduledDate: 'غدا' }, { durationMin: 0 }, { recurrence: { freq: 'yearly' } }]) {
      expect(() => planDayTaskActions([{ operation: 'create', title: 'ا' }, { operation: 'create', title: 'ب', ...bad } as never], [], 9)).toThrow();
    }
  });
});

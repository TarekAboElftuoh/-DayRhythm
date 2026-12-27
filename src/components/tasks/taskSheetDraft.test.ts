import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { draftFromTask, emptyDraft, planTaskSave } from './taskSheetDraft';

const TODAY = '2026-12-11';
const LISTS = ['عام', 'العمل'];

const makeTask = (extra: Partial<DayTask> = {}): DayTask => ({
  id: 't-1', title: 'قراءة فصل', completed: false, listId: 'عام', priority: 'medium',
  subtasks: [], createdAt: 1000, updatedAtMs: 1000, ...extra,
});

describe('emptyDraft & draftFromTask', () => {
  it('initializes emptyDraft with medium priority and first list fallback', () => {
    expect(emptyDraft(LISTS)).toMatchObject({ priority: 'medium', listId: 'عام', title: '', allowOverlap: false, emojiDismissed: false });
    expect(emptyDraft([]).listId).toBe('عام');
  });

  it('clones task fields without aliasing subtasks', () => {
    const task = makeTask({ subtasks: [{ id: 's1', title: 'أ', done: true, completedAt: 5000 }], notes: 'ملاحظة', emoji: '📚' });
    const draft = draftFromTask(task);
    draft.subtasks[0].title = 'ب';
    expect(task.subtasks[0].title).toBe('أ');
    expect(draft.notes).toBe('ملاحظة');
    expect(draft.emoji).toBe('📚');
  });
});

describe('planTaskSave — validation & create', () => {
  it('returns invalid for empty or whitespace-only title', () => {
    const d = emptyDraft(LISTS);
    expect(planTaskSave(null, d, TODAY)).toEqual({ kind: 'invalid' });
    expect(planTaskSave(null, { ...d, title: '   ' }, TODAY)).toEqual({ kind: 'invalid' });
    expect(planTaskSave(makeTask(), { ...draftFromTask(makeTask()), title: '  ' }, TODAY)).toEqual({ kind: 'invalid' });
  });

  it('applies day rule: inbox when untimed/non-recurring, todayIso when time or recurrence set', () => {
    const base = { ...emptyDraft(LISTS), title: 'مهمة' };
    const inbox = planTaskSave(null, base, TODAY);
    expect(inbox.kind).toBe('create');
    if (inbox.kind === 'create') expect(inbox.task.scheduledDate).toBeUndefined();

    const timed = planTaskSave(null, { ...base, scheduledTime: '09:30', allowOverlap: true }, TODAY);
    expect(timed.kind).toBe('create');
    if (timed.kind === 'create') {
      expect(timed.task.scheduledDate).toBe(TODAY);
      expect(timed.task.scheduledTime).toBe('09:30');
      expect(timed.task.allowOverlap).toBe(true);
    }

    const recurring = planTaskSave(null, { ...base, recurrence: { freq: 'daily', interval: 1 } }, TODAY);
    expect(recurring.kind).toBe('create');
    if (recurring.kind === 'create') expect(recurring.task.scheduledDate).toBe(TODAY);
  });

  it('drops allowOverlap on create when no time is set and respects emoji dismiss', () => {
    const untimed = planTaskSave(null, { ...emptyDraft(LISTS), title: 'شراء', scheduledDate: TODAY, allowOverlap: true }, TODAY, '🛒');
    expect(untimed.kind).toBe('create');
    if (untimed.kind === 'create') {
      expect(untimed.task.allowOverlap).toBeUndefined();
      expect(untimed.task.emoji).toBe('🛒');
    }

    const dismissed = planTaskSave(null, { ...emptyDraft(LISTS), title: 'شراء', emojiDismissed: true }, TODAY, '🛒');
    expect(dismissed.kind).toBe('create');
    if (dismissed.kind === 'create') expect(dismissed.task.emoji).toBeUndefined();
  });
});

describe('planTaskSave — edit diffing', () => {
  it('returns noop when nothing changed (even if autoEmoji is supplied)', () => {
    const task = makeTask({ scheduledDate: TODAY, scheduledTime: '10:00', notes: 'تفاصيل', rolledOver: true });
    expect(planTaskSave(task, draftFromTask(task), TODAY, '📚')).toEqual({ kind: 'noop' });
  });

  it('emits minimal diff with only changed keys', () => {
    const task = makeTask({ scheduledDate: TODAY, priority: 'medium', rolledOver: true });
    expect(planTaskSave(task, { ...draftFromTask(task), priority: 'high' }, TODAY)).toEqual({
      kind: 'patch', changes: { priority: 'high' },
    });
  });

  it('rescheduling spreads schedulePatch and clears rolledOver', () => {
    const task = makeTask({ scheduledDate: TODAY, scheduledTime: '08:00', rolledOver: true });
    expect(planTaskSave(task, { ...draftFromTask(task), scheduledTime: '09:15' }, TODAY)).toEqual({
      kind: 'patch', changes: { scheduledDate: TODAY, scheduledTime: '09:15', rolledOver: undefined },
    });
  });

  it('clearing scheduledDate also clears scheduledTime and drops allowOverlap', () => {
    const task = makeTask({ scheduledDate: TODAY, scheduledTime: '09:00', allowOverlap: true, rolledOver: true });
    expect(planTaskSave(task, { ...draftFromTask(task), scheduledDate: '' }, TODAY)).toEqual({
      kind: 'patch',
      changes: { scheduledDate: undefined, scheduledTime: undefined, rolledOver: undefined, allowOverlap: undefined },
    });
  });

  it('drops allowOverlap when time is cleared or toggled false, and converts empty notes to undefined', () => {
    const task = makeTask({ scheduledDate: TODAY, scheduledTime: '11:00', allowOverlap: true, notes: 'نص' });
    expect(planTaskSave(task, { ...draftFromTask(task), scheduledTime: '' }, TODAY)).toEqual({
      kind: 'patch',
      changes: { scheduledDate: TODAY, scheduledTime: undefined, rolledOver: undefined, allowOverlap: undefined },
    });
    expect(planTaskSave(task, { ...draftFromTask(task), allowOverlap: false, notes: '   ' }, TODAY)).toEqual({
      kind: 'patch', changes: { notes: undefined, allowOverlap: undefined },
    });
  });

  it('preserves subtask completedAt on rename and avoids spurious diff when unchanged', () => {
    const task = makeTask({
      subtasks: [
        { id: 's1', title: 'خطوة ١', done: true, completedAt: 9000 },
        { id: 's2', title: 'خطوة ٢', done: false },
      ],
    });
    const stripped = {
      ...draftFromTask(task),
      subtasks: [{ id: 's1', title: 'خطوة ١', done: true }, { id: 's2', title: 'خطوة ٢', done: false }],
    };
    expect(planTaskSave(task, stripped, TODAY)).toEqual({ kind: 'noop' });

    const renamed = {
      ...draftFromTask(task),
      subtasks: [{ id: 's1', title: 'خطوة ١ معدلة', done: true }, { id: 's2', title: 'خطوة ٢', done: false }],
    };
    expect(planTaskSave(task, renamed, TODAY)).toEqual({
      kind: 'patch',
      changes: {
        subtasks: [
          { id: 's1', title: 'خطوة ١ معدلة', done: true, completedAt: 9000 },
          { id: 's2', title: 'خطوة ٢', done: false },
        ],
      },
    });
  });

  it('dismissing emoji patches emoji to undefined', () => {
    const task = makeTask({ emoji: '📚' });
    expect(planTaskSave(task, { ...draftFromTask(task), emojiDismissed: true }, TODAY)).toEqual({
      kind: 'patch', changes: { emoji: undefined },
    });
  });
});

describe('seeded draft & gridVisibility', () => {
  it('seeds emptyDraft with date/time and creates a scheduled task from seed', () => {
    const seeded = emptyDraft(LISTS, { scheduledDate: '2026-12-12', scheduledTime: '14:30' });
    expect(seeded).toMatchObject({ scheduledDate: '2026-12-12', scheduledTime: '14:30', gridVisibility: 'grid' });
    const plan = planTaskSave(null, { ...seeded, title: 'مراجعة' }, TODAY);
    expect(plan.kind).toBe('create');
    if (plan.kind === 'create') {
      expect(plan.task).toMatchObject({ scheduledDate: '2026-12-12', scheduledTime: '14:30' });
      expect('gridVisibility' in plan.task).toBe(false);
    }
  });

  it('omits gridVisibility for grid/inbox and sets hidden or system when scheduled', () => {
    const hiddenPlan = planTaskSave(
      null,
      { ...emptyDraft(LISTS, { scheduledDate: TODAY }), title: 'دواء', gridVisibility: 'hidden' },
      TODAY,
    );
    expect(hiddenPlan.kind).toBe('create');
    if (hiddenPlan.kind === 'create') expect(hiddenPlan.task.gridVisibility).toBe('hidden');

    const inboxHidden = planTaskSave(
      null,
      { ...emptyDraft(LISTS), title: 'بريد', gridVisibility: 'hidden' },
      TODAY,
    );
    expect(inboxHidden.kind).toBe('create');
    if (inboxHidden.kind === 'create') expect('gridVisibility' in inboxHidden.task).toBe(false);
  });

  it('patches hidden -> grid as undefined, preserves visibility on date clear, and noops when unchanged', () => {
    const hiddenTask = makeTask({ scheduledDate: TODAY, gridVisibility: 'hidden' });
    expect(planTaskSave(hiddenTask, draftFromTask(hiddenTask), TODAY)).toEqual({ kind: 'noop' });

    expect(planTaskSave(hiddenTask, { ...draftFromTask(hiddenTask), gridVisibility: 'grid' }, TODAY)).toEqual({
      kind: 'patch', changes: { gridVisibility: undefined },
    });

    const clearedDate = planTaskSave(hiddenTask, { ...draftFromTask(hiddenTask), scheduledDate: '' }, TODAY);
    expect(clearedDate).toEqual({
      kind: 'patch', changes: { scheduledDate: undefined, scheduledTime: undefined, rolledOver: undefined },
    });
  });

  it('creates, updates, and clears prayerAnchor cleanly', () => {
    const anchor = { ref: 'fajr' as const, edge: 'after' as const, offsetMin: 20 };
    const created = planTaskSave(null, { ...emptyDraft(LISTS), title: 'أذكار', prayerAnchor: anchor }, TODAY);
    expect(created.kind).toBe('create');
    if (created.kind === 'create') {
      expect(created.task.scheduledDate).toBe(TODAY);
      expect(created.task.prayerAnchor).toEqual(anchor);
    }

    const existing = makeTask({ scheduledDate: TODAY, prayerAnchor: anchor });
    expect(planTaskSave(existing, draftFromTask(existing), TODAY)).toEqual({ kind: 'noop' });
    expect(planTaskSave(existing, { ...draftFromTask(existing), prayerAnchor: null }, TODAY)).toEqual({
      kind: 'patch', changes: { prayerAnchor: null },
    });
  });
});

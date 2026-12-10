import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { applyTaskFilters, groupUpcoming, overdueDays, selectLens, selectTriage } from './taskLenses';

const TODAY = '2026-12-10'; // Thursday
const TOMORROW = '2026-12-11';

const mk = (id: string, overrides: Partial<DayTask> = {}): DayTask => ({
  id,
  title: id,
  completed: false,
  listId: 'عام',
  priority: 'medium',
  subtasks: [],
  createdAt: 1,
  updatedAtMs: 1,
  ...overrides,
});

describe('selectLens', () => {
  const tasks = [
    mk('inbox_open'),
    mk('inbox_done', { completed: true }),
    mk('today_open', { scheduledDate: TODAY }),
    mk('today_done', { scheduledDate: TODAY, completed: true }),
    mk('past_open', { scheduledDate: '2026-12-08' }),
    mk('past_done', { scheduledDate: '2026-12-08', completed: true }),
    mk('upcoming', { scheduledDate: TOMORROW }),
    mk('deleted', { scheduledDate: TODAY, deleted: true }),
  ];

  it('selects inbox, today, upcoming, and all live tasks', () => {
    expect(selectLens(tasks, 'inbox', TODAY).map((t) => t.id)).toEqual(['inbox_open', 'inbox_done']);
    expect(selectLens(tasks, 'today', TODAY).map((t) => t.id)).toEqual(['today_open', 'today_done', 'past_open']);
    expect(selectLens(tasks, 'upcoming', TODAY).map((t) => t.id)).toEqual(['upcoming']);
    expect(selectLens(tasks, 'all', TODAY).map((t) => t.id)).toHaveLength(7);
  });
});

describe('applyTaskFilters', () => {
  const tasks = [
    mk('a', { title: 'شراء حليب', priority: 'high', listId: 'مشتريات' }),
    mk('b', { title: 'مكالمة', notes: 'Review API Spec', priority: 'low', listId: 'شغل', completed: true }),
    mk('c', { title: 'تجهيز', subtasks: [{ id: 's1', title: 'حجز التذكرة', done: false }], listId: 'عام' }),
  ];

  it('searches across title, notes, and subtasks and filters by priority/list/completed', () => {
    expect(applyTaskFilters(tasks, { query: 'api', priority: null, listId: null, hideCompleted: false }).map((t) => t.id)).toEqual(['b']);
    expect(applyTaskFilters(tasks, { query: 'التذكرة', priority: null, listId: null, hideCompleted: false }).map((t) => t.id)).toEqual(['c']);
    expect(applyTaskFilters(tasks, { query: '', priority: 'high', listId: 'مشتريات', hideCompleted: true }).map((t) => t.id)).toEqual(['a']);
    expect(applyTaskFilters(tasks, { query: '', priority: null, listId: null, hideCompleted: true }).map((t) => t.id)).toEqual(['a', 'c']);
  });
});

describe('groupUpcoming', () => {
  it('groups chronologically with بكرة, Arabic weekdays for next 6 days, and short date beyond', () => {
    const tasks = [
      mk('far', { scheduledDate: '2026-12-20' }),
      mk('tmr', { scheduledDate: TOMORROW }),
      mk('sat', { scheduledDate: '2026-12-12' }),
      mk('sun', { scheduledDate: '2026-12-13' }),
      mk('today_ignored', { scheduledDate: TODAY }),
    ];
    const groups = groupUpcoming(tasks, TODAY, TOMORROW);
    expect(groups.map((g) => g.dateIso)).toEqual(['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-20']);
    expect(groups[0].labelAr).toBe('بكرة');
    expect(groups[1].labelAr).toBe('السبت');
    expect(groups[2].labelAr).toBe('الأحد');
    expect(groups[3].labelAr).not.toBe('الأحد');
  });
});

describe('overdueDays & selectTriage', () => {
  it('computes overdueDays from preserved dueDate when open', () => {
    expect(overdueDays(mk('a', { dueDate: '2026-12-07', scheduledDate: TODAY }), TODAY)).toBe(3);
    expect(overdueDays(mk('b', { dueDate: TODAY }), TODAY)).toBe(0);
    expect(overdueDays(mk('c', { dueDate: '2026-12-07', completed: true }), TODAY)).toBe(0);
    expect(overdueDays(mk('d', { dueDate: '2026-12-07', deleted: true }), TODAY)).toBe(0);
  });

  it('selects live incomplete rolledOver tasks for triage', () => {
    const tasks = [
      mk('r1', { rolledOver: true }),
      mk('r2', { rolledOver: true, completed: true }),
      mk('r3', { rolledOver: true, deleted: true }),
      mk('r4'),
    ];
    expect(selectTriage(tasks).map((t) => t.id)).toEqual(['r1']);
  });
});

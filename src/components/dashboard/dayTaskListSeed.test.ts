import { describe, expect, it } from 'vitest';
import { mergeBackupTasks } from './dayTaskLww';
import { SEED_LISTS, seedTaskLists } from './dayTaskListSeed';
import { applyRemoveList, applyRenameList, DEFAULT_LISTS, migrateDayTask } from './dayTaskModel';

describe('task list seeding', () => {
  it('adds starter lists in order and dedupes existing custom lists', () => {
    const seeded = seedTaskLists([' شغل ', 'سفر', 'سفر', 'عام'], false);
    expect(seeded).toEqual([...SEED_LISTS, 'سفر']);
    expect(seedTaskLists(seeded, true)).toEqual(seeded);
  });

  it.each(SEED_LISTS)('keeps %s deleted after seeding and moves its tasks to عام', (name) => {
    const task = migrateDayTask({ listId: name }, 'test');
    const removed = applyRemoveList(seedTaskLists([], false), [task], name);
    expect(removed?.tasks[0].listId).toBe('عام');
    expect(seedTaskLists(removed?.customLists ?? [], true)).toEqual(SEED_LISTS.filter((list) => list !== name));
    expect(seedTaskLists([], true)).toEqual([]);
  });

  it('allows renaming a starter and never adds its old name during seed checks', () => {
    const task = migrateDayTask({ listId: 'شغل' }, 'test');
    const renamed = applyRenameList(seedTaskLists([], false), [task], 'شغل', 'مشاريع');
    expect(renamed?.tasks[0].listId).toBe('مشاريع');
    expect(seedTaskLists(renamed?.customLists ?? [], true)).toEqual(['مشاريع', 'بيت', 'مشتريات']);
  });

  it('protects only عام and allows starter names in explicit backup restores', () => {
    expect(DEFAULT_LISTS).toEqual(['عام']);
    expect(applyRemoveList([], [], 'عام')).toBeNull();
    expect(applyRenameList([], [], 'عام', 'سفر')).toBeNull();
    expect(applyRenameList(['سفر'], [], 'سفر', 'عام')).toBeNull();
    expect(mergeBackupTasks([], [], ['عام', 'بيت', ' بيت '], []).nextLists).toEqual(['بيت']);
  });
});

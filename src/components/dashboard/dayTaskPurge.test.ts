import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { DONE_TTL_MS, TOMBSTONE_TTL_MS, isExpiredCompleted, purgeStale } from './dayTaskPurge';

const mk = (id: string, extra: Partial<DayTask> = {}): DayTask => ({
  id, title: id, completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1, ...extra,
});

describe('isExpiredCompleted & purgeStale', () => {
  const now = DONE_TTL_MS + 10_000;

  it('keeps a completed task at exact 30d and purges at 30d + 1ms', () => {
    const exact = mk('exact', { completed: true, completedAt: now - DONE_TTL_MS, updatedAtMs: now - DONE_TTL_MS });
    const expired = mk('old', { completed: true, completedAt: now - DONE_TTL_MS - 1, updatedAtMs: now - DONE_TTL_MS - 1 });
    expect(isExpiredCompleted(exact, now)).toBe(false);
    expect(isExpiredCompleted(expired, now)).toBe(true);
    expect(purgeStale([exact, expired], now).map((t) => t.id)).toEqual(['exact']);
  });

  it('never purges legacy completed tasks missing completedAt', () => {
    const legacy = mk('legacy', { completed: true, updatedAtMs: 1 });
    expect(isExpiredCompleted(legacy, now)).toBe(false);
    const list = [legacy];
    expect(purgeStale(list, now)).toBe(list);
  });

  it('keeps reopened tasks and drops expired tombstones only past 30d', () => {
    const reopened = mk('open', { completed: false, updatedAtMs: 1 });
    const freshTomb = mk('tombFresh', { deleted: true, updatedAtMs: now - TOMBSTONE_TTL_MS });
    const oldTomb = mk('tombOld', { deleted: true, updatedAtMs: now - TOMBSTONE_TTL_MS - 1 });
    const tombCompleted = mk('tombDone', { deleted: true, completed: true, completedAt: 1, updatedAtMs: now - 10 });
    expect(isExpiredCompleted(tombCompleted, now)).toBe(false);
    expect(purgeStale([reopened, freshTomb, oldTomb, tombCompleted], now).map((t) => t.id))
      .toEqual(['open', 'tombFresh', 'tombDone']);
  });

  it('returns the exact same array reference when nothing is dropped', () => {
    const list = [
      mk('a', { completed: false }),
      mk('b', { completed: true, completedAt: now - 1000 }),
      mk('c', { completed: true }),
      mk('d', { deleted: true, updatedAtMs: now - 1000 }),
    ];
    expect(purgeStale(list, now)).toBe(list);
  });
});

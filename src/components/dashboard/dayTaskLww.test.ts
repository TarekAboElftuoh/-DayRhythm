import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { toDoc, toSpircPayload } from './dayTaskModel';
import { DONE_TTL_MS } from './dayTaskPurge';
import {
  TOMBSTONE_TTL_MS, applySpircTaskDelta, mergeBackupTasks, mergeFirestoreSnapshot, purgeStale,
} from './dayTaskLww';

const mk = (id: string, updatedAtMs: number, extra: Partial<DayTask> = {}): DayTask => ({
  id, title: id, completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs, ...extra,
});

describe('applySpircTaskDelta', () => {
  it('a newer tombstone blocks an older upsert; tie goes to delete; newer undo wins', () => {
    const deletedLocal = [mk('t_1', 10, { deleted: true })];
    expect(applySpircTaskDelta(deletedLocal, 't_1', toDoc(mk('t_1', 9)), false)).toBeNull();
    expect(applySpircTaskDelta(deletedLocal, 't_1', toSpircPayload(mk('t_1', 10)), false)).toBeNull();
    expect(applySpircTaskDelta(deletedLocal, 't_1', toDoc(mk('t_1', 11)), false)?.[0].deleted).toBeUndefined();

    // Soft-delete payload: older loses, tie goes to delete, newer wins.
    const liveLocal = [mk('t_1', 10)];
    expect(applySpircTaskDelta(liveLocal, 't_1', toSpircPayload(mk('t_1', 9, { deleted: true })), false)).toBeNull();
    expect(applySpircTaskDelta(liveLocal, 't_1', toSpircPayload(mk('t_1', 10, { deleted: true })), false)?.[0])
      .toMatchObject({ deleted: true, updatedAtMs: 10 });
    expect(applySpircTaskDelta(liveLocal, 't_1', toSpircPayload(mk('t_1', 12, { deleted: true })), false)?.[0])
      .toMatchObject({ deleted: true, updatedAtMs: 12 });
  });

  it('accepts unknown ids, rejects id mismatch and empty payloads', () => {
    expect(applySpircTaskDelta([], 't_1', toDoc(mk('t_1', 1)), false)).toHaveLength(1);
    expect(applySpircTaskDelta([], 't_1', toDoc(mk('t_9', 1)), false)).toBeNull();
    expect(applySpircTaskDelta([], 't_1', {}, false)).toBeNull();
  });

  it('hard delete respects timestamps, ties go to delete, keeps unknown tombstones, legacy fallback works', () => {
    const live = [mk('t_1', 10)];
    // Older delete vs newer local edit -> local edit stays.
    expect(applySpircTaskDelta(live, 't_1', {}, true, 100, 9)).toBeNull();
    // Tie -> delete wins at real timestamp 10.
    expect(applySpircTaskDelta(live, 't_1', {}, true, 100, 10)?.[0]).toMatchObject({ deleted: true, updatedAtMs: 10 });
    // Newer delete -> delete wins at real timestamp 15.
    expect(applySpircTaskDelta(live, 't_1', {}, true, 100, 15)?.[0]).toMatchObject({ deleted: true, updatedAtMs: 15 });
    // Delete with no local copy -> tombstone kept at real timestamp.
    expect(applySpircTaskDelta([], 't_1', {}, true, 100, 12)?.[0]).toMatchObject({ id: 't_1', deleted: true, updatedAtMs: 12 });
    // Legacy untimestamped delete -> ties local without inflating clock, or stamps now when missing.
    expect(applySpircTaskDelta([mk('t_1', 5)], 't_1', {}, true, 50)?.[0]).toMatchObject({ deleted: true, updatedAtMs: 5 });
    expect(applySpircTaskDelta([], 't_1', {}, true, 50)?.[0]).toMatchObject({ id: 't_1', deleted: true, updatedAtMs: 50 });
  });

  it('drops local row on winning expired completed delta and ignores expired server replays', () => {
    const now = DONE_TTL_MS + 10_000;
    const expired = mk('t_1', 20, { completed: true, completedAt: 1 });
    expect(applySpircTaskDelta([mk('t_1', 5), mk('t_2', 5)], 't_1', toDoc(expired), false, now)?.map((t) => t.id))
      .toEqual(['t_2']);
    expect(applySpircTaskDelta([], 't_1', toDoc(expired), false, now)).toBeNull();
  });
});

describe('mergeFirestoreSnapshot', () => {
  it('legacy remote docs without updatedAtMs win over newer local copies', () => {
    const legacyDoc = { id: 't_1', title: 'remote', completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1 };
    const { nextAll } = mergeFirestoreSnapshot([mk('t_1', 999)], [{ id: 't_1', data: legacyDoc }]);
    expect(nextAll[0].title).toBe('remote');
  });

  it('a newer or tied local tombstone stays hidden and is returned for re-deletion', () => {
    const res = mergeFirestoreSnapshot([mk('t_1', 20, { deleted: true })], [{ id: 't_1', data: toDoc(mk('t_1', 10)) }]);
    expect(res.nextAll[0].deleted).toBe(true);
    expect(res.resurrectedIdsToDelete).toEqual(['t_1']);
    const tie = mergeFirestoreSnapshot([mk('t_1', 10, { deleted: true })], [{ id: 't_1', data: toDoc(mk('t_1', 10)) }]);
    expect(tie.nextAll[0].deleted).toBe(true);
    expect(tie.resurrectedIdsToDelete).toEqual(['t_1']);
  });

  it('keeps a newer local live copy, drops live ids missing remotely, retains tombstones', () => {
    const local = [mk('t_1', 20, { title: 'mine' }), mk('t_2', 5), mk('t_3', 5, { deleted: true })];
    const { nextAll, resurrectedIdsToDelete } = mergeFirestoreSnapshot(local, [{ id: 't_1', data: toDoc(mk('t_1', 10)) }]);
    expect(nextAll.map((t) => [t.id, t.title, t.deleted ?? false])).toEqual([['t_1', 'mine', false], ['t_3', 't_3', true]]);
    expect(resurrectedIdsToDelete).toEqual([]);
  });

  it('drops expired remote doc and queues id for delete, while local reopened copy beats expired remote', () => {
    const now = DONE_TTL_MS + 10_000;
    const expiredRemote = mk('t_old', 10, { completed: true, completedAt: 1 });
    const expiredRemote2 = mk('t_reopen', 10, { completed: true, completedAt: 1 });
    const localReopened = mk('t_reopen', 20, { completed: false });
    const res = mergeFirestoreSnapshot(
      [localReopened],
      [{ id: 't_old', data: toDoc(expiredRemote) }, { id: 't_reopen', data: toDoc(expiredRemote2) }],
      now,
    );
    expect(res.nextAll.map((t) => [t.id, t.completed])).toEqual([['t_reopen', false]]);
    expect(res.resurrectedIdsToDelete).toEqual(['t_old']);
  });
});

describe('mergeBackupTasks', () => {
  it('missing or [] rows never wipe or change anything', () => {
    const local = [mk('t_1', 5)];
    for (const rows of [undefined, []]) {
      const res = mergeBackupTasks(local, rows, undefined, []);
      expect(res.nextAll).toBe(local);
      expect(res.mergedCount).toBe(0);
      expect(res.listsGrew).toBe(false);
    }
  });

  it('inserts unknown live rows and tombstones, replaces only when winning, keeps original updatedAtMs', () => {
    const local = [mk('t_1', 10, { title: 'local' }), mk('t_2', 10)];
    const rows = [toDoc(mk('t_1', 9, { title: 'old' })), toDoc(mk('t_2', 30, { title: 'newer' })), toDoc(mk('t_3', 7)),
      toSpircPayload(mk('t_4', 50, { deleted: true }))];
    const res = mergeBackupTasks(local, rows, ['سفر', 'عام', 3], ['شغل2']);
    expect(res.nextAll.find((t) => t.id === 't_1')?.title).toBe('local');
    expect(res.nextAll.find((t) => t.id === 't_2')).toMatchObject({ title: 'newer', updatedAtMs: 30 });
    expect(res.nextAll.find((t) => t.id === 't_4')).toMatchObject({ deleted: true, updatedAtMs: 50 });
    expect(res.changedLive.map((t) => t.id).sort()).toEqual(['t_2', 't_3']);
    expect(res.changedTombstones.map((t) => t.id)).toEqual(['t_4']);
    expect(res.mergedCount).toBe(3);
    expect(res.nextLists).toEqual(['شغل2', 'سفر']);
    expect(res.listsGrew).toBe(true);
  });

  it('a newer or tied backup tombstone replaces a local live task; an older one does not', () => {
    expect(mergeBackupTasks([mk('t_1', 10)], [toSpircPayload(mk('t_1', 9, { deleted: true }))], undefined, []).mergedCount).toBe(0);
    const tie = mergeBackupTasks([mk('t_1', 10)], [toSpircPayload(mk('t_1', 10, { deleted: true }))], undefined, []);
    expect(tie.changedTombstones.map((t) => t.id)).toEqual(['t_1']);
    expect(tie.nextAll[0].deleted).toBe(true);
    const res = mergeBackupTasks([mk('t_1', 5)], [toSpircPayload(mk('t_1', 9, { deleted: true }))], undefined, []);
    expect(res.changedTombstones.map((t) => t.id)).toEqual(['t_1']);
    expect(res.nextAll[0].deleted).toBe(true);
  });

  it('old backup with expired completed task cannot resurrect', () => {
    const now = DONE_TTL_MS + 10_000;
    const expired = toDoc(mk('t_exp', 50, { completed: true, completedAt: 1 }));
    const res = mergeBackupTasks([], [expired], undefined, [], now);
    expect(res.nextAll).toEqual([]);
    expect(res.mergedCount).toBe(0);
  });
});

describe('purgeStale re-export', () => {
  it('drops tombstones and completed tasks older than 30 days and preserves ref when unchanged', () => {
    const now = TOMBSTONE_TTL_MS + 1000;
    const fresh = [mk('a', now - 10, { deleted: true }), mk('b', 1)];
    expect(purgeStale(fresh, now)).toBe(fresh);
    expect(purgeStale([mk('c', 1, { deleted: true }), mk('d', 1), mk('e', 1, { completed: true, completedAt: 1 })], now).map((t) => t.id))
      .toEqual(['d']);
  });
});

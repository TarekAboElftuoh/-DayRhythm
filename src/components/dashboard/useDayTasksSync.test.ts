import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';

type Snap = { docs: { id: string; data: () => object }[]; metadata: { fromCache: boolean } };
const listeners = vi.hoisted(() => [] as ((snap: never) => void)[]);

vi.mock('react', () => ({ useEffect: (effect: () => void) => { effect(); } }));
vi.mock('../../firebase/core', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), deleteDoc: vi.fn(() => Promise.resolve()), doc: vi.fn(), setDoc: vi.fn(() => Promise.resolve()),
  runTransaction: vi.fn(),
  onSnapshot: (_ref: unknown, ...args: unknown[]) => {
    listeners.push(args.find((a) => typeof a === 'function') as (snap: never) => void);
    return () => undefined;
  },
}));

import { useDayTasksSync } from './useDayTasksSync';

const task: DayTask = { id: 'a', title: 'a', completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1 };
const emptySnap = (fromCache: boolean): Snap => ({ docs: [], metadata: { fromCache } });

const start = () => {
  const commit = vi.fn<(next: DayTask[]) => void>();
  const local = [task, { ...task, id: 'b' }];
  useDayTasksSync({
    uid: 'u1', allRef: { current: local }, customListsRef: { current: [] }, hydratedRef: { current: false },
    pendingBackupRef: { current: null }, commit, commitLists: vi.fn(), mergeBackup: vi.fn(() => 0),
  });
  return { commit, emit: (snap: Snap) => listeners[0](snap as never) };
};

describe('day task sync, offline launch', () => {
  beforeEach(() => {
    listeners.length = 0;
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  });

  it('keeps local tasks when the empty answer comes from the cache', () => {
    const { commit, emit } = start();
    emit(emptySnap(true));
    expect(commit).not.toHaveBeenCalled();
  });

  it('never removes a local task on a partial cached answer (first offline edit)', () => {
    const { commit, emit } = start();
    const onlyA = (fromCache: boolean): Snap => ({ docs: [{ id: 'a', data: () => task }], metadata: { fromCache } });
    emit(onlyA(true));
    expect(commit.mock.lastCall![0].map((t) => t.id)).toEqual(['a', 'b']);
    emit(onlyA(false));
    expect(commit.mock.lastCall![0].map((t) => t.id)).toEqual(['a']);
  });

  it('still applies an empty list the server confirms', () => {
    const { commit, emit } = start();
    emit(emptySnap(false));
    expect(commit).toHaveBeenCalledWith([]);
  });
});

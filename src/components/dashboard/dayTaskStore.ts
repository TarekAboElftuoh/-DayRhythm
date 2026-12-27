import { collection, deleteDoc, doc, runTransaction, setDoc } from 'firebase/firestore';
import { db } from '../../firebase/core';
import type { DayTask } from '../../types/rhythm/dayTask';
import { migrateDayTask, toDoc } from './dayTaskModel';
import { purgeStale } from './dayTaskPurge';
import { saveJson } from '../../utils/persistedSetter';
import { cleanCustomLists, SEED_LISTS, seedTaskLists } from './dayTaskListSeed';

export { loadLists, LS_LISTS } from '../../utils/dayTaskLists';

/** DayTask storage I/O: localStorage cache reads + fire-and-forget Firestore writes. */

export const LS_TASKS = 'dr.dayTasks.v1';
const LS_LISTS_SEEDED = 'dr.dayTaskListsSeeded.v1';
const LS_DIRTY_IDS = 'dr.dayTasksDirty.v1';

export function loadDirtyTaskIds(): Set<string> {
  const rows = readLs(LS_DIRTY_IDS);
  return new Set(Array.isArray(rows) ? rows.filter((x): x is string => typeof x === 'string' && x.length > 0) : []);
}

export function markTaskDirty(id: string): void {
  const next = loadDirtyTaskIds();
  next.add(id);
  saveJson(LS_DIRTY_IDS)([...next].slice(-200));
}

export function clearDirtyTaskIds(ids: readonly string[]): void {
  if (!ids.length) return;
  const next = loadDirtyTaskIds();
  let changed = false;
  for (const id of ids) if (next.delete(id)) changed = true;
  if (changed) saveJson(LS_DIRTY_IDS)([...next]);
}

function readLs(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null;

/** Lazy read migration only (tombstones kept); storage is rewritten on the next user action, never on load. */
export function loadTasks(): DayTask[] {
  const rows = readLs(LS_TASKS);
  if (!Array.isArray(rows)) return [];
  return purgeStale(rows.filter(isObject).map((r, i) => migrateDayTask(r, `t_ls_${i}`)), Date.now());
}

export const loadListsSeeded = (): boolean => readLs(LS_LISTS_SEEDED) === true;
export const markListsSeeded = (): void => saveJson(LS_LISTS_SEEDED)(true);

const ignore = (): undefined => undefined;

export const dayTasksCollection = (uid: string) => collection(db, 'users', uid, 'dayTasks');
export const dayTaskListsDoc = (uid: string) => doc(db, 'users', uid, 'dayTaskMeta', 'lists');
const taskDoc = (uid: string, id: string) => doc(db, 'users', uid, 'dayTasks', id);

/** Hard delete: Firestore never stores tombstones (old clients would show them). */
export function deleteTaskDoc(uid: string, id: string): void {
  void deleteDoc(taskDoc(uid, id)).catch(ignore);
}

/** Full-document write (no merge) so cleared optional fields really clear. Tombstones become deletes. */
export function writeTaskDoc(uid: string, t: DayTask): void {
  if (t.deleted) {
    clearDirtyTaskIds([t.id]);
    return deleteTaskDoc(uid, t.id);
  }
  markTaskDirty(t.id);
  void setDoc(taskDoc(uid, t.id), toDoc(t)).then(() => clearDirtyTaskIds([t.id]), ignore);
}

export function writeCustomListsDoc(uid: string, lists: string[]): void {
  void setDoc(dayTaskListsDoc(uid), { lists, seeded: true }).catch(ignore);
}

/** Check the current marker inside the transaction so another device's deletion wins over seeding. */
export function initializeCustomListsDoc(uid: string, guestLists: string[]): Promise<string[]> {
  const ref = dayTaskListsDoc(uid);
  return runTransaction(db, async (transaction) => {
    const data = (await transaction.get(ref)).data();
    const remote = cleanCustomLists(Array.isArray(data?.lists) ? data.lists : []);
    const seeded = data?.seeded === true;
    const additions = seeded ? guestLists.filter((name) => !SEED_LISTS.includes(name)) : guestLists;
    const lists = seedTaskLists([...remote, ...additions], seeded);
    if (!seeded || lists.length > remote.length) transaction.set(ref, { lists, seeded: true });
    return lists;
  });
}

/** Uploads tasks that only existed on this device while signed out. */
export function uploadGuestTasks(uid: string, tasks: DayTask[]): void {
  tasks.forEach((t) => writeTaskDoc(uid, t));
}

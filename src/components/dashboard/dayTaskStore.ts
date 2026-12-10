import { collection, deleteDoc, doc, runTransaction, setDoc } from 'firebase/firestore';
import { db } from '../../firebase/core';
import type { DayTask } from '../../types/rhythm/dayTask';
import { migrateDayTask, toDoc } from './dayTaskModel';
import { purgeExpiredTombstones } from './dayTaskLww';
import { saveJson } from '../../utils/persistedSetter';
import { cleanCustomLists, SEED_LISTS, seedTaskLists } from './dayTaskListSeed';

/** DayTask storage I/O: localStorage cache reads + fire-and-forget Firestore writes. */

export const LS_TASKS = 'dr.dayTasks.v1';
export const LS_LISTS = 'dr.dayTaskLists.v1';
const LS_LISTS_SEEDED = 'dr.dayTaskListsSeeded.v1';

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
  return purgeExpiredTombstones(rows.filter(isObject).map((r, i) => migrateDayTask(r, `t_ls_${i}`)), Date.now());
}

export function loadLists(): string[] {
  const rows = readLs(LS_LISTS);
  return cleanCustomLists(Array.isArray(rows) ? rows : []);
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
  if (t.deleted) return deleteTaskDoc(uid, t.id);
  void setDoc(taskDoc(uid, t.id), toDoc(t)).catch(ignore);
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

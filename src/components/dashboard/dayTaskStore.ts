import { collection, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase/core';
import type { DayTask } from '../../types/rhythm/dayTask';
import { migrateDayTask, toDoc } from './dayTaskModel';
import { purgeExpiredTombstones } from './dayTaskLww';

/** DayTask storage I/O: localStorage cache reads + fire-and-forget Firestore writes. */

export const LS_TASKS = 'dr.dayTasks.v1';
export const LS_LISTS = 'dr.dayTaskLists.v1';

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
  return Array.isArray(rows) ? rows.filter((x): x is string => typeof x === 'string') : [];
}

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
  void setDoc(dayTaskListsDoc(uid), { lists }).catch(ignore);
}

/** Uploads tasks that only existed on this device while signed out. */
export function uploadGuestTasks(uid: string, tasks: DayTask[]): void {
  tasks.forEach((t) => writeTaskDoc(uid, t));
}

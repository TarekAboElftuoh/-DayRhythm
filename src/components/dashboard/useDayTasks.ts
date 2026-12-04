import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db } from '../../firebase/core';
import { markGuestDayData, mergeDayTasksById, takeGuestDayData } from './dayTaskSync';
import { persistedSetter, saveJson } from '../../utils/persistedSetter';

export type TaskPriority = 'high' | 'medium' | 'low';
export interface Subtask { id: string; title: string; done: boolean }
export interface DayTask {
  id: string;
  title: string;
  completed: boolean;
  listId: string;
  priority: TaskPriority;
  dueDate?: string;
  dueTime?: string;
  /** Length on the timeline; absent = point in time. */
  durationMin?: number;
  subtasks: Subtask[];
  rolledOver?: boolean;
  emoji?: string;
  createdAt: number;
}

export const DEFAULT_LISTS = ['عام', 'شغل', 'بيت', 'مشتريات'];
const LS_TASKS = 'dr.dayTasks.v1';
const LS_LISTS = 'dr.dayTaskLists.v1';
const PRIORITY_ORDER: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

export const newId = (): string => `t_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function readLs<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function clean(t: DayTask): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: t.id, title: t.title, completed: t.completed, listId: t.listId, priority: t.priority,
    subtasks: t.subtasks, createdAt: t.createdAt,
  };
  if (t.dueDate) out.dueDate = t.dueDate;
  if (t.dueTime) out.dueTime = t.dueTime;
  if (t.durationMin && t.durationMin > 0) out.durationMin = t.durationMin;
  if (t.rolledOver) out.rolledOver = true;
  if (t.emoji) out.emoji = t.emoji;
  return out;
}

export function normalize(raw: Record<string, unknown>, fallbackId: string): DayTask {
  const p = raw.priority;
  return {
    id: String(raw.id ?? fallbackId),
    title: String(raw.title ?? ''),
    completed: raw.completed === true,
    listId: typeof raw.listId === 'string' && raw.listId ? raw.listId : DEFAULT_LISTS[0],
    priority: p === 'high' || p === 'low' ? p : 'medium',
    dueDate: typeof raw.dueDate === 'string' && raw.dueDate ? raw.dueDate : undefined,
    dueTime: typeof raw.dueTime === 'string' && raw.dueTime ? raw.dueTime : undefined,
    durationMin: typeof raw.durationMin === 'number' && raw.durationMin > 0 ? raw.durationMin : undefined,
    subtasks: Array.isArray(raw.subtasks) ? (raw.subtasks as Subtask[]) : [],
    rolledOver: raw.rolledOver === true ? true : undefined,
    emoji: typeof raw.emoji === 'string' && raw.emoji ? raw.emoji : undefined,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
  };
}

export function sortTasks(list: DayTask[]): DayTask[] {
  return [...list].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const pr = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (pr) return pr;
    return b.createdAt - a.createdAt;
  });
}

/** Insert-or-replace by id. Re-inserting a deleted task is the Undo restore. */
export const insertTask = (prev: DayTask[], t: DayTask): DayTask[] =>
  prev.some((x) => x.id === t.id) ? prev.map((x) => (x.id === t.id ? t : x)) : [t, ...prev];

/** Open (not completed) DayTasks — the single source for the tab badge and header count. */
export const countOpenTasks = (list: DayTask[]): number => list.filter((t) => !t.completed).length;

export const normalizeListName = (name: string): string => name.trim().slice(0, 24);

/** Rename a custom list. Default/duplicate/empty targets are rejected (returns null). */
export function applyRenameList(
  customLists: string[], tasks: DayTask[], from: string, to: string
): { customLists: string[]; tasks: DayTask[] } | null {
  const n = normalizeListName(to);
  if (!n || n === from || DEFAULT_LISTS.includes(from) || DEFAULT_LISTS.includes(n) || customLists.includes(n)) return null;
  return {
    customLists: customLists.map((l) => (l === from ? n : l)),
    tasks: tasks.map((t) => (t.listId === from ? { ...t, listId: n } : t)),
  };
}

/** Remove a custom list; its tasks fall back safely to the first default list (`عام`). */
export function applyRemoveList(
  customLists: string[], tasks: DayTask[], name: string
): { customLists: string[]; tasks: DayTask[] } | null {
  if (DEFAULT_LISTS.includes(name)) return null;
  return {
    customLists: customLists.filter((l) => l !== name),
    tasks: tasks.map((t) => (t.listId === name ? { ...t, listId: DEFAULT_LISTS[0] } : t)),
  };
}

export function useDayTasks(todayIso: string) {
  const [tasks, rawSetTasks] = useState<DayTask[]>(() => readLs<DayTask[]>(LS_TASKS, []));
  const [setTasks] = useState(() => persistedSetter(rawSetTasks, saveJson(LS_TASKS)));
  const [customLists, rawSetCustomLists] = useState<string[]>(() => readLs<string[]>(LS_LISTS, []));
  const [setCustomLists] = useState(() => persistedSetter(rawSetCustomLists, saveJson(LS_LISTS)));
  const [uid, setUid] = useState<string | null>(auth.currentUser?.uid ?? null);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const customListsRef = useRef(customLists);
  customListsRef.current = customLists;
  const uidRef = useRef(uid);
  uidRef.current = uid;

  // True only once auth has confirmed nobody is signed in (not while it is still restoring).
  const signedOutRef = useRef(false);
  const prevUidRef = useRef(uid);

  useEffect(() => onAuthStateChanged(auth, (u) => {
    const next = u?.uid ?? null;
    // Leaving an account: drop its tasks so they are not written back or handed to the next one.
    if (prevUidRef.current && prevUidRef.current !== next) {
      tasksRef.current = [];
      customListsRef.current = [];
      setTasks([]);
      setCustomLists([]);
    }
    prevUidRef.current = next;
    signedOutRef.current = next === null;
    if (next === null) markGuestDayData();
    setUid(next);
  }), []);

  // Real-time sync: Firestore is the source of truth once signed in.
  useEffect(() => {
    if (!uid) return undefined;
    // Work done while signed out is merged into the account on the first snapshot, not overwritten.
    const guest = takeGuestDayData();
    const unsubTasks = onSnapshot(
      collection(db, 'users', uid, 'dayTasks'),
      (snap) => {
        const remote = snap.docs.map((d) => normalize(d.data(), d.id));
        if (!guest.tasksPending()) return setTasks(remote);
        const { merged, localOnly } = mergeDayTasksById(remote, tasksRef.current);
        localOnly.forEach((t) => void setDoc(doc(db, 'users', uid, 'dayTasks', t.id), clean(t)).catch(() => undefined));
        guest.tasksDone();
        setTasks(merged);
      },
      () => { /* offline/permission: keep local cache */ }
    );
    const unsubLists = onSnapshot(
      doc(db, 'users', uid, 'dayTaskMeta', 'lists'),
      (snap) => {
        const l = snap.data()?.lists;
        const remote = Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string') : null;
        if (guest.listsPending()) {
          const merged = Array.from(new Set([...(remote ?? []), ...customListsRef.current]));
          guest.listsDone();
          if (merged.length > (remote?.length ?? 0)) {
            void setDoc(doc(db, 'users', uid, 'dayTaskMeta', 'lists'), { lists: merged }).catch(() => undefined);
          }
          return setCustomLists(merged);
        }
        if (remote) setCustomLists(remote);
      },
      () => { /* keep local */ }
    );
    return () => { unsubTasks(); unsubLists(); };
  }, [uid]);

  const persist = useCallback((t: DayTask) => {
    const u = uidRef.current;
    if (!u) {
      if (signedOutRef.current) markGuestDayData();
      return;
    }
    void setDoc(doc(db, 'users', u, 'dayTasks', t.id), clean(t)).catch(() => undefined);
  }, []);

  const upsert = useCallback((t: DayTask) => {
    setTasks((prev) => insertTask(prev, t));
    persist(t);
  }, [persist]);

  const patch = useCallback((id: string, changes: Partial<DayTask>) => {
    const cur = tasksRef.current.find((x) => x.id === id);
    if (!cur) return;
    upsert({ ...cur, ...changes });
  }, [upsert]);

  const remove = useCallback((id: string) => {
    setTasks((prev) => prev.filter((x) => x.id !== id));
    const u = uidRef.current;
    if (u) void deleteDoc(doc(db, 'users', u, 'dayTasks', id)).catch(() => undefined);
  }, []);

  const addList = useCallback((name: string) => {
    const n = name.trim().slice(0, 24);
    if (!n) return;
    setCustomLists((prev) => {
      if (prev.includes(n) || DEFAULT_LISTS.includes(n)) return prev;
      const next = [...prev, n];
      const u = uidRef.current;
      if (u) void setDoc(doc(db, 'users', u, 'dayTaskMeta', 'lists'), { lists: next }).catch(() => undefined);
      return next;
    });
  }, []);

  const saveLists = useCallback((next: string[]) => {
    const u = uidRef.current;
    if (u) void setDoc(doc(db, 'users', u, 'dayTaskMeta', 'lists'), { lists: next }).catch(() => undefined);
  }, []);

  const renameList = useCallback((from: string, to: string) => {
    const res = applyRenameList(customListsRef.current, tasksRef.current, from, to);
    if (!res) return;
    setCustomLists(res.customLists);
    customListsRef.current = res.customLists;
    saveLists(res.customLists);
    for (const t of res.tasks) if (t.listId !== tasksRef.current.find((x) => x.id === t.id)?.listId) upsert(t);
  }, [saveLists, upsert]);

  const removeList = useCallback((name: string) => {
    const res = applyRemoveList(customListsRef.current, tasksRef.current, name);
    if (!res) return;
    setCustomLists(res.customLists);
    customListsRef.current = res.customLists;
    saveLists(res.customLists);
    for (const t of res.tasks) if (t.listId !== tasksRef.current.find((x) => x.id === t.id)?.listId) upsert(t);
  }, [saveLists, upsert]);

  // Auto-rollover: incomplete tasks with a past due date move to today.
  useEffect(() => {
    if (!todayIso) return;
    for (const t of tasksRef.current) {
      if (!t.completed && t.dueDate && t.dueDate < todayIso) {
        upsert({ ...t, dueDate: todayIso, rolledOver: true });
      }
    }
  }, [todayIso, tasks, upsert]);

  const lists = useMemo(() => {
    const extra = tasks.map((t) => t.listId).filter((l) => !DEFAULT_LISTS.includes(l) && !customLists.includes(l));
    return [...DEFAULT_LISTS, ...customLists, ...Array.from(new Set(extra))];
  }, [tasks, customLists]);

  return { tasks, lists, upsert, patch, remove, addList, renameList, removeList };
}

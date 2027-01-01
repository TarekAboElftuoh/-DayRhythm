import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../../firebase/core';
import type { DayTask, TaskRolloverMode } from '../../types/rhythm/dayTask';
import { markGuestDayData } from './dayTaskSync';
import { useDayTasksSync } from './useDayTasksSync';
import { saveJson } from '../../utils/persistedSetter';
import {
  DEFAULT_LISTS, applyRemoveList, applyRenameList, applyTaskPatchesBatch, insertTask, normalizeListName, applyRollover,
  stampTask, toSpircPayload, visibleTasks,
} from './dayTaskModel';
import { applySpircTaskDelta, mergeBackupTasks } from './dayTaskLww';
import { seedTaskLists } from './dayTaskListSeed';
import {
  LS_LISTS, LS_TASKS, loadLists, loadListsSeeded, loadTasks, markListsSeeded, writeCustomListsDoc, writeTaskDoc,
} from './dayTaskStore';
import { publishDayTask, registerDayTaskSink } from './dayTaskBus';
import { loadRolloverMode, saveRolloverMode } from './rolloverMode';
import { completeRepeating, type DayClock } from './taskCompletionDay';
import { withdrawNextInstance } from './dayTaskRecurrence';

export type { DayTask, Subtask, TaskPriority } from '../../types/rhythm/dayTask';
export { DEFAULT_LISTS, applyRemoveList, applyRenameList, applyTaskPatchesBatch, clean, countOpenTasks, insertTask, newId, normalize, sortTasks } from './dayTaskModel';

/** `clockNow` reads the app clock when a task is ticked; without it every tick counts for `todayIso`. */
export function useDayTasks(todayIso: string, clockNow?: RefObject<() => Pick<DayClock, 'nowMin' | 'wakeMin'>>) {
  // `all` keeps tombstones (state + localStorage); the public `tasks` never does.
  const [all, rawSetAll] = useState<DayTask[]>(loadTasks);
  const [customLists, rawSetCustomLists] = useState<string[]>(loadLists);
  const [uid, setUid] = useState<string | null>(auth.currentUser?.uid ?? null);
  const [rolloverMode, setRolloverModeState] = useState(loadRolloverMode);
  const setRolloverMode = useCallback((mode: TaskRolloverMode) => {
    setRolloverModeState(mode);
    saveRolloverMode(mode);
  }, []);
  const allRef = useRef(all);
  allRef.current = all;
  const customListsRef = useRef(customLists);
  customListsRef.current = customLists;
  const uidRef = useRef(uid);
  uidRef.current = uid;
  // Backups read/merge nothing until the account's tasks are loaded (signed out: localStorage is the truth).
  const hydratedRef = useRef(uid === null);
  const pendingBackupRef = useRef<{ rows: readonly unknown[]; lists: readonly unknown[] | undefined } | null>(null);
  // True only once auth has confirmed nobody is signed in (not while it is still restoring).
  const signedOutRef = useRef(false);
  const prevUidRef = useRef(uid);

  // Refs update eagerly so back-to-back writes (list rename loops, rollover) see each other.
  const rollRef = useRef({ todayIso, rolloverMode }); rollRef.current = { todayIso, rolloverMode };
  const commit = useCallback((input: DayTask[]) => {
    const { todayIso: day, rolloverMode: mode } = rollRef.current;
    const next = day ? applyRollover(input, day, mode) : input; // every write lands rolled over
    if (Object.is(next, allRef.current)) return;
    allRef.current = next; rawSetAll(next); saveJson(LS_TASKS)(next);
  }, []);
  const commitLists = useCallback((next: string[]) => {
    customListsRef.current = next; rawSetCustomLists(next); saveJson(LS_LISTS)(next);
  }, []);

  useEffect(() => onAuthStateChanged(auth, (u) => {
    const next = u?.uid ?? null;
    // Leaving an account: drop its tasks so they are not written back or handed to the next one.
    if (prevUidRef.current && prevUidRef.current !== next) {
      commit([]);
      commitLists([]);
    }
    prevUidRef.current = next;
    signedOutRef.current = next === null;
    hydratedRef.current = next === null;
    pendingBackupRef.current = null;
    if (next === null) {
      markGuestDayData();
      customListsRef.current = seedTaskLists(customListsRef.current, loadListsSeeded());
      rawSetCustomLists(customListsRef.current);
    }
    setUid(next);
  }), [commit, commitLists]);
  const saveLists = useCallback((next: string[]) => {
    commitLists(next);
    markListsSeeded();
    if (uidRef.current) writeCustomListsDoc(uidRef.current, next);
  }, [commitLists]);
  /** Backup restore (LWW, merge-only). Signed in: deferred until the first snapshot so it never beats Firestore blind. */
  const mergeBackup = useCallback((rows: readonly unknown[], lists: readonly unknown[] | undefined): number => {
    const u = uidRef.current;
    if (u && !hydratedRef.current) {
      pendingBackupRef.current = { rows, lists };
      return 0;
    }
    const res = mergeBackupTasks(allRef.current, rows, lists, customListsRef.current);
    if (res.mergedCount) {
      commit(res.nextAll);
      if (u) [...res.changedLive, ...res.changedTombstones].forEach((t) => { writeTaskDoc(u, t); publishDayTask(t, toSpircPayload(t)); });
      else if (signedOutRef.current) markGuestDayData();
    }
    if (res.listsGrew) saveLists(res.nextLists);
    return res.mergedCount;
  }, [commit, saveLists]);
  useDayTasksSync({ uid, allRef, customListsRef, hydratedRef, pendingBackupRef, commit, commitLists, mergeBackup });
  /** Local user write → Firestore + Spirc. Signed out: local state + localStorage only. */
  const persist = useCallback((t: DayTask) => {
    const u = uidRef.current;
    if (u) {
      writeTaskDoc(u, t);
      publishDayTask(t, toSpircPayload(t));
    } else if (signedOutRef.current) markGuestDayData();
  }, []);

  const upsert = useCallback((t: DayTask) => {
    const now = Date.now();
    const prev = allRef.current.find((x) => x.id === t.id);
    let stamped = stampTask(prev, t, now);
    let nextAll = insertTask(allRef.current, stamped);
    let spawned: DayTask | null = null;
    if (stamped.completed && (!prev || !prev.completed)) {
      const clock = { todayIso, ...(clockNow?.current() ?? { nowMin: 0, wakeMin: 0 }) };
      ({ done: stamped, next: spawned } = completeRepeating(stamped, nextAll, clock, now));
      nextAll = insertTask(nextAll, stamped);
      if (spawned) nextAll = insertTask(nextAll, spawned);
    }
    const withdrawn = prev?.completed && !stamped.completed ? withdrawNextInstance(prev, nextAll, now) : null;
    if (withdrawn) nextAll = insertTask(nextAll, withdrawn);
    commit(nextAll);
    persist(stamped);
    if (spawned) persist(spawned);
    if (withdrawn) persist(withdrawn);
  }, [clockNow, commit, persist, todayIso]);

  const patch = useCallback((id: string, changes: Partial<DayTask>) => {
    const cur = allRef.current.find((x) => x.id === id && !x.deleted);
    if (cur) upsert({ ...cur, ...changes });
  }, [upsert]);
  const patchMany = useCallback((entries: ReadonlyArray<{ readonly id: string; readonly changes: Partial<DayTask> }>) => {
    const { nextAll, changed } = applyTaskPatchesBatch(allRef.current, entries, Date.now());
    if (!changed.length) return;
    commit(nextAll);
    changed.forEach(persist);
  }, [commit, persist]);
  const remove = useCallback((id: string) => {
    const cur = allRef.current.find((x) => x.id === id && !x.deleted);
    if (cur) upsert({ ...cur, deleted: true });
  }, [upsert]);

  const addList = useCallback((name: string) => {
    const n = normalizeListName(name);
    const prev = customListsRef.current;
    if (!n || prev.includes(n) || DEFAULT_LISTS.includes(n)) return;
    saveLists([...prev, n]);
  }, [saveLists]);

  const applyListChange = useCallback((res: { customLists: string[]; tasks: DayTask[] } | null) => {
    if (!res) return;
    saveLists(res.customLists);
    const before = new Map(allRef.current.map((t) => [t.id, t.listId] as const));
    for (const t of res.tasks) if (t.listId !== before.get(t.id)) upsert(t);
  }, [saveLists, upsert]);

  const renameList = useCallback((from: string, to: string) => {
    applyListChange(applyRenameList(customListsRef.current, visibleTasks(allRef.current), from, to));
  }, [applyListChange]);
  const removeList = useCallback((name: string) => {
    applyListChange(applyRemoveList(customListsRef.current, visibleTasks(allRef.current), name));
  }, [applyListChange]);

  // Auto-rollover: incomplete live tasks scheduled in the past move to today; the deadline stays.
  useEffect(() => commit(allRef.current), [todayIso, commit, rolloverMode]);

  // Sync/backup planes reach this single instance through the bus. Remote applies never re-persist.
  useEffect(() => registerDayTaskSink({
    applyRemote: (id, payload, deleted, timestampMs) => {
      const next = applySpircTaskDelta(allRef.current, id, payload, deleted, Date.now(), timestampMs);
      if (next) commit(next);
    },
    mergeBackup,
    backupFields: () => (hydratedRef.current
      ? { dayTasks: allRef.current.map(toSpircPayload), dayTaskLists: customListsRef.current }
      : null),
  }), [commit, mergeBackup]);

  const tasks = useMemo(() => visibleTasks(all), [all]);

  const lists = useMemo(() => {
    const extra = tasks.map((t) => t.listId).filter((l) => !DEFAULT_LISTS.includes(l) && !customLists.includes(l));
    return [...DEFAULT_LISTS, ...customLists, ...Array.from(new Set(extra))];
  }, [tasks, customLists]);
  return { tasks, lists, rolloverMode, setRolloverMode, upsert, patch, patchMany, remove, addList, renameList, removeList };
}

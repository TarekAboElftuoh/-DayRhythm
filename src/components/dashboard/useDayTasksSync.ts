import { useEffect, type MutableRefObject } from 'react';
import { onSnapshot } from 'firebase/firestore';
import type { DayTask } from '../../types/rhythm/dayTask';
import { mergeDayTasksById, takeGuestDayData } from './dayTaskSync';
import { migrateDayTask, visibleTasks } from './dayTaskModel';
import { mergeFirestoreSnapshot, purgeStale } from './dayTaskLww';
import { seedTaskLists } from './dayTaskListSeed';
import {
  clearDirtyTaskIds, dayTaskListsDoc, dayTasksCollection, deleteTaskDoc, initializeCustomListsDoc,
  loadDirtyTaskIds, uploadGuestTasks, writeTaskDoc,
} from './dayTaskStore';

interface DayTasksSyncParams {
  uid: string | null;
  allRef: MutableRefObject<DayTask[]>;
  customListsRef: MutableRefObject<string[]>;
  hydratedRef: MutableRefObject<boolean>;
  pendingBackupRef: MutableRefObject<{ rows: readonly unknown[]; lists: readonly unknown[] | undefined } | null>;
  commit: (next: DayTask[]) => void;
  commitLists: (next: string[]) => void;
  mergeBackup: (rows: readonly unknown[], lists: readonly unknown[] | undefined) => number;
}

export function useDayTasksSync({
  uid, allRef, customListsRef, hydratedRef, pendingBackupRef, commit, commitLists, mergeBackup,
}: DayTasksSyncParams): void {
  // Real-time sync: Firestore is the source of truth once signed in, merged per id by LWW.
  useEffect(() => {
    if (!uid) return undefined;
    // Work done while signed out is merged into the account on the first snapshot, not overwritten.
    const guest = takeGuestDayData();
    let tasksLoaded = false, listsLoaded = false, initializing = false, active = true;
    const finishHydration = () => {
      if (!tasksLoaded || !listsLoaded) return;
      hydratedRef.current = true;
      const pending = pendingBackupRef.current;
      pendingBackupRef.current = null;
      if (pending) mergeBackup(pending.rows, pending.lists);
    };
    const unsubTasks = onSnapshot(
      dayTasksCollection(uid),
      // Metadata changes: a server-confirmed empty list must still arrive after the skipped cached one.
      { includeMetadataChanges: true },
      (snap) => {
        // Offline with an empty cache proves nothing: keep the local tasks.
        if (snap.metadata.fromCache && snap.docs.length === 0) return;
        const remote = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
        if (guest.tasksPending()) {
          const remoteTasks = remote.map((r) => migrateDayTask(r.data, r.id));
          const { merged, localOnly } = mergeDayTasksById(remoteTasks, visibleTasks(allRef.current));
          uploadGuestTasks(uid, localOnly);
          guest.tasksDone();
          commit(purgeStale(merged, Date.now()));
        } else {
          const { nextAll, resurrectedIdsToDelete, unackedLocalToUpload } = mergeFirestoreSnapshot(
            allRef.current, remote, Date.now(), loadDirtyTaskIds(), snap.metadata.fromCache
          );
          // A cached echo of an unsent write must not clear its unsynced mark.
          if (!snap.metadata.fromCache) clearDirtyTaskIds(remote.map((r) => r.id));
          resurrectedIdsToDelete.forEach((id) => deleteTaskDoc(uid, id));
          unackedLocalToUpload.forEach((t) => writeTaskDoc(uid, t));
          commit(purgeStale(nextAll, Date.now()));
        }
        tasksLoaded = true;
        finishHydration();
      },
      () => { /* offline/permission: keep local cache */ }
    );
    const unsubLists = onSnapshot(
      dayTaskListsDoc(uid),
      { includeMetadataChanges: true },
      (snap) => {
        const data = snap.data();
        const mergingGuest = guest.listsPending();
        if (data?.seeded === true && !mergingGuest) {
          commitLists(seedTaskLists(Array.isArray(data.lists) ? data.lists : [], true));
          listsLoaded = true;
          return finishHydration();
        }
        if (snap.metadata.fromCache || initializing) return;
        initializing = true;
        const current = customListsRef.current;
        void initializeCustomListsDoc(uid, mergingGuest ? current : []).then((lists) => {
          if (!active) return;
          guest.listsDone();
          if (customListsRef.current === current) commitLists(lists);
          listsLoaded = true;
          finishHydration();
        }).catch(() => { /* Keep the local cache. */ }).finally(() => { initializing = false; });
      },
      () => { /* keep local */ }
    );
    return () => { active = false; unsubTasks(); unsubLists(); };
  }, [uid, allRef, customListsRef, hydratedRef, pendingBackupRef, commit, commitLists, mergeBackup]);
}

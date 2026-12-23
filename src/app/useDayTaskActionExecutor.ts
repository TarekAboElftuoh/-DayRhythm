import { useCallback } from 'react';
import type { DayTaskStoreApi, TaskActionProposal, TaskExecutionResult, DeletedWorkspaceSnapshot } from '../types/dayrhythm';
import type { TaskListActionProposal } from '../types/rhythm/integrations';
import { DEFAULT_LISTS } from '../components/dashboard/dayTaskModel';
import { planDayTaskActions, planTaskLists } from './dayTaskActions';

type Store = DayTaskStoreApi & {
  lists?: string[];
  addList?: (name: string) => void;
  renameList?: (name: string, to: string) => void;
  removeList?: (name: string) => void;
};

export function executeDayTaskActions(store: Store, actions: (TaskActionProposal | TaskListActionProposal)[]) {
  const { tasks, lists, addList, renameList, removeList } = store;
  const rows = new Map(tasks.map(t => [t.id, t]));
  const results: TaskExecutionResult[] = [];
  const deletedSnapshots: DeletedWorkspaceSnapshot[] = [];
  const commit: (() => void)[] = [];
  const names = new Set(lists);
  const now = Date.now();
  for (const action of actions) {
    if ('listName' in action) {
      if (!lists || !addList || !renameList || !removeList) throw new Error('القوائم غير متاحة');
      const [{ operation, name, newName, status }] = planTaskLists([action], [...names]);
      if (operation === 'create_list') {
        names.add(name);
        commit.push(() => addList(name));
      } else {
        names.delete(name);
        if (newName) names.add(newName);
        commit.push(() => newName ? renameList(name, newName) : removeList(name));
        for (const [id, t] of rows) if (t.listId === name) rows.set(id, { ...t, listId: newName ?? DEFAULT_LISTS[0] });
      }
      results.push({ title: newName ?? name, operation, status, taskListId: newName ?? name });
      continue;
    }
    const plan = planDayTaskActions([action], [...rows.values()], now);
    results.push(...plan.results);
    deletedSnapshots.push(...plan.deletedSnapshots);
    for (const write of plan.writes) {
      switch (write.kind) {
        case 'upsert':
          rows.set(write.task.id, write.task);
          commit.push(() => store.upsert(write.task));
          break;
        case 'patch':
          rows.set(write.id, { ...rows.get(write.id)!, ...write.changes });
          commit.push(() => store.patch(write.id, write.changes));
          break;
        case 'remove':
          rows.delete(write.id);
          commit.push(() => store.remove(write.id));
      }
    }
  }
  for (const save of commit) save();
  return { googleSynced: true, results, deletedSnapshots };
}

export function useDayTaskActionExecutor(store: Store) {
  return useCallback(async (actions: (TaskActionProposal | TaskListActionProposal)[]) =>
    executeDayTaskActions(store, actions), [store]);
}

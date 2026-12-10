import { useCallback } from 'react';
import type { DayTaskStoreApi, TaskActionProposal } from '../types/dayrhythm';
import { planDayTaskActions } from './dayTaskActions';

export function useDayTaskActionExecutor({ tasks, upsert, patch, remove }: DayTaskStoreApi) {
  return useCallback(async (actions: TaskActionProposal[]) => {
    const { writes, results, deletedSnapshots } = planDayTaskActions(actions, tasks, Date.now());
    for (const write of writes) {
      switch (write.kind) {
        case 'upsert': upsert(write.task); break;
        case 'patch': patch(write.id, write.changes); break;
        case 'remove': remove(write.id); break;
      }
    }
    return { googleSynced: true, results, deletedSnapshots };
  }, [tasks, upsert, patch, remove]);
}

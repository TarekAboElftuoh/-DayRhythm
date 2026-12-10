import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { DAY_TASK_EDIT_EVENT, hasPendingDayTaskEdit } from '../tasks/dayTaskEditBridge';

/** Shows the المهام tab for an edit request that no mounted tasks panel took (i.e. not split). */
export function useDayTaskEditRequest(setMode: Dispatch<SetStateAction<'schedule' | 'tasks'>>): void {
  useEffect(() => {
    // Deferred so a mounted panel's listener runs first, whatever the registration order.
    const onRequest = () => queueMicrotask(() => { if (hasPendingDayTaskEdit()) setMode('tasks'); });
    window.addEventListener(DAY_TASK_EDIT_EVENT, onRequest);
    return () => window.removeEventListener(DAY_TASK_EDIT_EVENT, onRequest);
  }, [setMode]);
}

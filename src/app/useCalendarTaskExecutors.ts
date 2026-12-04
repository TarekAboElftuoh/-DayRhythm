import { useCalendarActionExecutor, type UseCalendarActionExecutorParams } from './useCalendarActionExecutor';
import { useTaskActionExecutor, type UseTaskActionExecutorParams } from './useTaskActionExecutor';

export interface UseCalendarTaskExecutorsParams
  extends UseCalendarActionExecutorParams,
    UseTaskActionExecutorParams {}

export { useCalendarActionExecutor } from './useCalendarActionExecutor';
export { useTaskActionExecutor } from './useTaskActionExecutor';

export function useCalendarTaskExecutors(p: UseCalendarTaskExecutorsParams) {
  const { handleApplyOfflineActions, executeCalendarActionsNow } = useCalendarActionExecutor(p);
  const { executeTaskActionsNow } = useTaskActionExecutor(p);
  return { handleApplyOfflineActions, executeCalendarActionsNow, executeTaskActionsNow };
}

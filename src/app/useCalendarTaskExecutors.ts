import { useCalendarActionExecutor, type UseCalendarActionExecutorParams } from './useCalendarActionExecutor';

export type UseCalendarTaskExecutorsParams = UseCalendarActionExecutorParams;
export { useCalendarActionExecutor } from './useCalendarActionExecutor';

export function useCalendarTaskExecutors(p: UseCalendarTaskExecutorsParams) {
  return useCalendarActionExecutor(p);
}

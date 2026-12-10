/** Hands a "open this task's full editor" request from the time grid to the tasks panel. */
export const DAY_TASK_EDIT_EVENT = 'dayrhythm:day-task-edit';

let pending: string | null = null;

export function requestDayTaskEdit(dayTaskId: string): void {
  pending = dayTaskId;
  window.dispatchEvent(new Event(DAY_TASK_EDIT_EVENT));
}

export const hasPendingDayTaskEdit = (): boolean => pending !== null;

/** Read once: a later remount of the panel must not reopen the editor. */
export function takePendingDayTaskEdit(): string | null {
  const id = pending;
  pending = null;
  return id;
}

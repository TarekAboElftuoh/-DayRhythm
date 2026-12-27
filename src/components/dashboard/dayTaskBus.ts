import { sendEntity } from '../../services/spircClient';
import type { DayTask, DayTaskDoc } from '../../types/rhythm/dayTask';

/** Reserved `task:<id>` entity: the legacy Google Tasks refresh signal, never a DayTask. */
export const TASK_SIGNAL_ID = 'sync_signal';

export interface DayTaskBackupFields { dayTasks: DayTaskDoc[]; dayTaskLists: string[] }

/** Implemented by the single useDayTasks instance; remote applies must not re-persist or re-publish. */
export interface DayTaskSink {
  applyRemote(id: string, payload: Record<string, unknown>, deleted: boolean, timestampMs?: number): void;
  mergeBackup(rows: readonly unknown[], lists: readonly unknown[] | undefined): number;
  /** null until hydrated, so a backup never captures an unloaded (empty) task list. */
  backupFields(): DayTaskBackupFields | null;
}

interface PendingMerge { rows: readonly unknown[]; lists: readonly unknown[] | undefined }

/** Module-level sink (same pattern as entityBus) so sync/backup planes need no hook threading. */
let activeSink: DayTaskSink | null = null;
let pendingMerge: PendingMerge | null = null;

const listsOf = (lists: unknown): readonly unknown[] | undefined => (Array.isArray(lists) ? lists : undefined);

export function registerDayTaskSink(sink: DayTaskSink): () => void {
  activeSink = sink;
  const queued = pendingMerge;
  pendingMerge = null;
  if (queued) sink.mergeBackup(queued.rows, queued.lists);
  return () => {
    if (activeSink === sink) activeSink = null;
  };
}

/** Always true: a `task:*` frame is fully handled here (no sink → Firestore covers it). */
export function applyRemoteDayTask(
  id: string, payload: Record<string, unknown>, deleted: boolean, timestampMs?: number,
): boolean {
  if (timestampMs === undefined) {
    activeSink?.applyRemote(id, payload, deleted);
  } else {
    activeSink?.applyRemote(id, payload, deleted, timestampMs);
  }
  return true;
}

/** Merge-only restore. Non-array rows (old backups) → 0. No sink yet → keep the latest call for register. */
export function mergeDayTasksFromBackup(rows: unknown, lists: unknown): number {
  if (!Array.isArray(rows)) return 0;
  if (!activeSink) {
    pendingMerge = { rows, lists: listsOf(lists) };
    return 0;
  }
  return activeSink.mergeBackup(rows, listsOf(lists));
}

export function dayTaskBackupFields(): Partial<DayTaskBackupFields> {
  const fields = activeSink?.backupFields() ?? null;
  return fields ? { dayTasks: fields.dayTasks, dayTaskLists: fields.dayTaskLists } : {};
}

/** Publishes one DayTask (tombstones included) as `task:<id>`. The signal id is refused. */
export function publishDayTask(task: DayTask, serializedPayload: DayTaskDoc): boolean {
  if (task.id === TASK_SIGNAL_ID) return false;
  return sendEntity('task', task.id, serializedPayload);
}

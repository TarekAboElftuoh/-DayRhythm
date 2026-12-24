import { useCallback, useState } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  CalendarActionProposal,
  CalendarExecutionResult,
  DayTaskStoreApi,
  DeletedWorkspaceSnapshot,
  GoogleCalendarEventItem,
  TaskActionProposal,
} from '../types/dayrhythm';
import type { GoogleLinkState } from '../services/googleOfflineAccess';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { applyQueuedCalendarActions, serializeCalendarPatches } from './applyQueuedCalendarActions';
import { workspaceActionCopy as copy } from './workspaceActionCopy';
import { toastWriteError } from './googleWriteToken';
import { useDayTaskActionExecutor } from './useDayTaskActionExecutor';
import { useGoogleQueueFlush } from './useGoogleQueueFlush';
import { withClientEventIds } from './calendarWriteTransport';
import { getCalendarAccessToken } from '../services/googleCalendarAuth';
import {
  type FailedGoogleOp,
  isAuthFailure,
  isNetworkFailure,
  type QueuedGoogleOp,
  readGoogleFailedEdits,
  readGoogleOfflineQueue,
  resolveCalendarActionTargets,
  resolveRelativeCalendarStarts,
  writeGoogleFailedEdits,
  writeGoogleOfflineQueue,
} from '../utils/appHelpers/googleActions';

export interface UseWorkspaceActionsParams {
  activeTimeZone: string;
  authUser: User | null;
  needsAuth: boolean;
  googleLinkState: GoogleLinkState;
  onWorkspaceOnline?: () => void;
  onReconnectGoogle?: () => Promise<void>;
  calendarEvents: GoogleCalendarEventItem[];
  dayTasks: DayTaskStoreApi;
  lastDeletedWorkspaceItem: DeletedWorkspaceSnapshot | null;
  restoredOpIdsRef: React.MutableRefObject<Set<string>>;
  setCalendarEvents: React.Dispatch<React.SetStateAction<GoogleCalendarEventItem[]>>;
  setLastDeletedWorkspaceItem: React.Dispatch<React.SetStateAction<DeletedWorkspaceSnapshot | null>>;
  executeCalendarActionsNow: (
    actions: CalendarActionProposal[],
    options?: { isUndoRestore?: boolean; alreadyResolved?: boolean; silent?: true }
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[] }>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useWorkspaceActions(p: UseWorkspaceActionsParams) {
  const [queuedGoogleOpsCount, setQueuedGoogleOpsCount] = useState<number>(() => readGoogleOfflineQueue().length);
  const [failedGoogleOps, setFailedGoogleOps] = useState<FailedGoogleOp[]>(() => readGoogleFailedEdits());

  const { flushQueue, isFlushingGoogleOps, pendingQueueError, handleSyncPendingGoogleOps } = useGoogleQueueFlush({
    authUser: p.authUser,
    needsAuth: p.needsAuth,
    googleLinkState: p.googleLinkState,
    onWorkspaceOnline: p.onWorkspaceOnline,
    onReconnectGoogle: p.onReconnectGoogle,
    setQueuedGoogleOpsCount,
    setFailedGoogleOps,
    executeCalendarActionsNow: p.executeCalendarActionsNow,
    showToast: p.showToast,
  });

  const queueGoogleOp = useCallback(
    (kind: QueuedGoogleOp['kind'], actions: QueuedGoogleOp['actions'], reason: 'offline' | 'auth' = 'offline') => {
      const next = [
        ...readGoogleOfflineQueue(),
        { id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, kind, actions, createdAtMs: Date.now() },
      ];
      writeGoogleOfflineQueue(next);
      setQueuedGoogleOpsCount(next.length);
      p.showToast(copy.queued[reason]);
    },
    [p.showToast]
  );

  const handleExecuteCalendarActions = useCallback(
    async (
      actions: CalendarActionProposal[],
      options?: { isUndoRestore?: boolean; silent?: true }
    ): Promise<{ googleSynced: boolean; results: CalendarExecutionResult[]; queued?: boolean }> => {
      if (actions.length === 0) return { googleSynced: false, results: [] };
      const queueNow = (reason: 'offline' | 'auth', retryNow = false) => {
        queueGoogleOp('calendar', resolved, reason);
        p.setCalendarEvents((prev) => applyQueuedCalendarActions(prev, resolved, p.activeTimeZone));
        void flushQueue({ force: true, retryNow });
        return { googleSynced: false, results: [], queued: true };
      };
      if (options?.silent) return serializeCalendarPatches(actions, () =>
        p.executeCalendarActionsNow(actions, { ...options, alreadyResolved: true }));
      const resolved = withClientEventIds(options?.isUndoRestore
        ? actions
        : resolveCalendarActionTargets(resolveRelativeCalendarStarts(actions, p.activeTimeZone), p.calendarEvents));
      if (navigator.onLine === false) return queueNow('offline');
      // The link state can lag behind a token that already works, so only a missing token queues the edit.
      if (p.googleLinkState !== 'online' && !getCalendarAccessToken()) return queueNow('auth', true);
      // An older edit of the same event still waits: keep the order, or it would overwrite this one.
      const ids = new Set(resolved.flatMap((a) => a.eventId ?? []));
      if (ids.size > 0 && readGoogleOfflineQueue().some((op) => op.kind === 'calendar' &&
        (op.actions as CalendarActionProposal[]).some((a) => a.eventId && ids.has(a.eventId)))) return queueNow('auth', true);
      try {
        return await p.executeCalendarActionsNow(resolved, { ...options, alreadyResolved: true });
      } catch (err: unknown) {
        if (isNetworkFailure(err)) return queueNow('offline');
        if (isAuthFailure(err)) return queueNow('auth');
        toastWriteError(err, p.showToast);
        throw err;
      }
    },
    [p.activeTimeZone, p.calendarEvents, p.executeCalendarActionsNow, p.googleLinkState, p.setCalendarEvents, p.showToast, queueGoogleOp, flushQueue]
  );

  const executeDayTaskActions = useDayTaskActionExecutor(p.dayTasks);
  const handleExecuteTaskActions = useCallback(async (actions: TaskActionProposal[], options?: { isUndoRestore?: boolean }) => {
    const result = await executeDayTaskActions(actions);
    const snapshot = result.deletedSnapshots.at(-1);
    if (snapshot) p.setLastDeletedWorkspaceItem(snapshot);
    if (result.results.length > 0) {
      // A deletion already shows the undo pill.
      if (!snapshot || options?.isUndoRestore) p.showToast(options?.isUndoRestore ? copy.restored : copy.updated(result.results.length));
    }
    return result;
  }, [executeDayTaskActions, p.setLastDeletedWorkspaceItem, p.showToast]);

  const dismissFailedGoogleOp = useCallback((id: string) => {
    const next = readGoogleFailedEdits().filter((f) => f.id !== id);
    writeGoogleFailedEdits(next);
    setFailedGoogleOps(next);
  }, []);

  const retryFailedGoogleOp = useCallback((id: string) => {
    const existing = readGoogleFailedEdits();
    const target = existing.find((f) => f.id === id);
    if (!target) return;
    const nextFailed = existing.filter((f) => f.id !== id);
    writeGoogleFailedEdits(nextFailed);
    setFailedGoogleOps(nextFailed);
    const { status: _s, errorMessage: _m, failedAtMs: _t, ...op } = target;
    const nextQueue = [...readGoogleOfflineQueue(), op];
    writeGoogleOfflineQueue(nextQueue);
    setQueuedGoogleOpsCount(nextQueue.length);
    void flushQueue();
  }, [flushQueue]);

  const handleUndoWorkspaceDelete = useCallback(async () => {
    const snap = p.lastDeletedWorkspaceItem;
    if (!snap) return;
    if (p.restoredOpIdsRef.current.has(snap.opId)) {
      p.setLastDeletedWorkspaceItem(null);
      return;
    }
    p.restoredOpIdsRef.current.add(snap.opId);
    p.setLastDeletedWorkspaceItem(null);

    try {
      if (snap.kind === 'task') {
        await handleExecuteTaskActions(
          [{ operation: 'create', taskListId: snap.taskListId || '@default', title: snap.title,
            notes: snap.notes, dueDateIso: snap.dueDateIso, restore: snap.dayTask }],
          { isUndoRestore: true }
        );
      } else {
        await handleExecuteCalendarActions(
          [{
            operation: 'create',
            calendarId: snap.calendarId || 'primary',
            title: snap.title,
            dateIso: snap.dateIso || getDateIsoInTimeZone(p.activeTimeZone),
            startTime24: snap.startTime24 || '09:00',
            durationMinutes: typeof snap.durationMinutes === 'number' ? snap.durationMinutes : 30,
            description: snap.description,
          }],
          { isUndoRestore: true }
        );
      }
    } catch {
      p.restoredOpIdsRef.current.delete(snap.opId);
      p.showToast(snap.kind === 'task' ? copy.restoreFailed.task : copy.restoreFailed.calendar, 'error');
    }
  }, [p.activeTimeZone, handleExecuteCalendarActions, handleExecuteTaskActions, p.lastDeletedWorkspaceItem, p.restoredOpIdsRef, p.setLastDeletedWorkspaceItem, p.showToast]);

  return {
    queuedGoogleOpsCount, isFlushingGoogleOps, pendingQueueError, handleSyncPendingGoogleOps,
    failedGoogleOps, dismissFailedGoogleOp, retryFailedGoogleOp,
    handleExecuteCalendarActions, handleExecuteTaskActions, handleUndoWorkspaceDelete,
  };
}

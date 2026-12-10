import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  CalendarActionProposal,
  CalendarExecutionResult,
  DayTaskStoreApi,
  DeletedWorkspaceSnapshot,
  GoogleCalendarEventItem,
  TaskActionProposal,
  TaskExecutionResult,
} from '../types/dayrhythm';
import { getCalendarAccessToken, getOrRefreshCalendarAccessToken } from '../services/googleCalendarAuth';
import type { GoogleLinkState } from '../services/googleOfflineAccess';
import { computeEventRangeInTimeZone, getDateIsoInTimeZone } from '../engines/prayerEngine';
import { toastWriteError } from './googleWriteToken';
import { useDayTaskActionExecutor } from './useDayTaskActionExecutor';
import {
  type FailedGoogleOp,
  getErrorHttpStatus,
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
  calendarEvents: GoogleCalendarEventItem[];
  dayTasks: DayTaskStoreApi;
  lastDeletedWorkspaceItem: DeletedWorkspaceSnapshot | null;
  restoredOpIdsRef: React.MutableRefObject<Set<string>>;
  setCalendarEvents: React.Dispatch<React.SetStateAction<GoogleCalendarEventItem[]>>;
  setLastDeletedWorkspaceItem: React.Dispatch<React.SetStateAction<DeletedWorkspaceSnapshot | null>>;
  executeCalendarActionsNow: (
    actions: CalendarActionProposal[],
    options?: { isUndoRestore?: boolean; alreadyResolved?: boolean }
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[] }>;
  executeTaskActionsNow: (
    taskActions: TaskActionProposal[],
    options?: { isUndoRestore?: boolean; alreadyResolved?: boolean }
  ) => Promise<{ googleSynced: boolean; results: TaskExecutionResult[] }>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useWorkspaceActions(p: UseWorkspaceActionsParams) {
  const [queuedGoogleOpsCount, setQueuedGoogleOpsCount] = useState<number>(() => readGoogleOfflineQueue().length);
  const [failedGoogleOps, setFailedGoogleOps] = useState<FailedGoogleOp[]>(() => readGoogleFailedEdits());

  const queueGoogleOp = useCallback(
    (kind: QueuedGoogleOp['kind'], actions: QueuedGoogleOp['actions'], reason: 'offline' | 'auth' = 'offline') => {
      const next = [
        ...readGoogleOfflineQueue(),
        { id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, kind, actions, createdAtMs: Date.now() },
      ];
      writeGoogleOfflineQueue(next);
      setQueuedGoogleOpsCount(next.length);
      p.showToast(
        reason === 'auth'
          ? '🔑 انتهت الجلسة — التعديل اتحفظ وهيتنفذ في Google تلقائياً بعد تجديد الربط'
          : '📴 مفيش إنترنت — التعديل اتحفظ وهيتنفذ في Google لوحده أول ما النت يرجع'
      );
    },
    [p.showToast]
  );

  const handleExecuteCalendarActions = useCallback(
    async (
      actions: CalendarActionProposal[],
      options?: { isUndoRestore?: boolean }
    ): Promise<{ googleSynced: boolean; results: CalendarExecutionResult[]; queued?: boolean }> => {
      if (actions.length === 0) return { googleSynced: false, results: [] };
      const queueNow = (resolved: CalendarActionProposal[], reason: 'offline' | 'auth' = 'offline') => {
        queueGoogleOp('calendar', resolved, reason);
        const deleteIds = new Set(resolved.filter((a) => a.operation === 'delete').map((a) => a.eventId));
        p.setCalendarEvents((prev) => {
          const kept = prev.filter((e) => !deleteIds.has(e.id));
          const created = resolved
            .filter((a) => a.operation === 'create' && a.dateIso && a.startTime24)
            .map((a, i) => {
              const { startDateTime, endDateTime } = computeEventRangeInTimeZone(
                a.dateIso, a.startTime24, a.durationMinutes, p.activeTimeZone
              );
              return {
                id: `queued-${Date.now()}-${i}`,
                calendarId: a.calendarId || 'primary',
                summary: a.title,
                description: a.description || '',
                start: startDateTime,
                end: endDateTime,
                isAllDay: false,
              } as GoogleCalendarEventItem;
            });
          return [...kept, ...created].sort((x, y) => x.start.localeCompare(y.start));
        });
        return { googleSynced: false, results: [], queued: true };
      };
      const resolved = options?.isUndoRestore
        ? actions
        : resolveCalendarActionTargets(resolveRelativeCalendarStarts(actions, p.activeTimeZone), p.calendarEvents);
      if (navigator.onLine === false) return queueNow(resolved, 'offline');
      if (p.googleLinkState !== 'online') return queueNow(resolved, p.googleLinkState === 'offline' ? 'offline' : 'auth');
      try {
        return await p.executeCalendarActionsNow(resolved, { ...options, alreadyResolved: true });
      } catch (err: unknown) {
        if (isNetworkFailure(err)) return queueNow(resolved, 'offline');
        if (isAuthFailure(err)) return queueNow(resolved, 'auth');
        toastWriteError(err, p.showToast);
        throw err;
      }
    },
    [p.activeTimeZone, p.calendarEvents, p.executeCalendarActionsNow, p.googleLinkState, p.setCalendarEvents, p.showToast, queueGoogleOp]
  );

  const executeDayTaskActions = useDayTaskActionExecutor(p.dayTasks);
  const handleExecuteTaskActions = useCallback(async (actions: TaskActionProposal[], options?: { isUndoRestore?: boolean }) => {
    const result = await executeDayTaskActions(actions);
    const snapshot = result.deletedSnapshots.at(-1);
    if (snapshot) p.setLastDeletedWorkspaceItem(snapshot);
    if (result.results.length > 0) {
      p.showToast(options?.isUndoRestore ? 'تم استرجاع المهمة ✓'
        : snapshot ? 'تم حذف المهمة — يمكنك التراجع الآن ✓'
          : `تم تحديث المهام بنجاح (${result.results.length} عمليات) ✓`);
    }
    return result;
  }, [executeDayTaskActions, p.setLastDeletedWorkspaceItem, p.showToast]);

  const flushingQueueRef = useRef(false);
  const flushQueue = useCallback(async () => {
    if (!p.authUser || p.needsAuth || p.googleLinkState !== 'online') return;
    if (flushingQueueRef.current || navigator.onLine === false) return;
    const token = getCalendarAccessToken() || (await getOrRefreshCalendarAccessToken());
    if (!token) return;
    const queue = readGoogleOfflineQueue();
    if (queue.length === 0) return;
    flushingQueueRef.current = true;
    let done = 0;
    try {
      for (const op of queue) {
        try {
          if (op.kind === 'calendar') {
            await p.executeCalendarActionsNow(op.actions as CalendarActionProposal[], { alreadyResolved: true });
          } else {
            await p.executeTaskActionsNow(op.actions as TaskActionProposal[], { alreadyResolved: true });
          }
          done += 1;
          const rest = readGoogleOfflineQueue().filter((q) => q.id !== op.id);
          writeGoogleOfflineQueue(rest);
          setQueuedGoogleOpsCount(rest.length);
        } catch (err: unknown) {
          const status = getErrorHttpStatus(err);
          // Preserve op & stop replay on offline, 401/auth, or 5xx; never silently drop.
          if (isNetworkFailure(err) || isAuthFailure(err) || status === 401 || (status !== undefined && status >= 500)) {
            break;
          }
          if (status === 400 || status === 404 || status === 409) {
            const rest = readGoogleOfflineQueue().filter((q) => q.id !== op.id);
            writeGoogleOfflineQueue(rest);
            setQueuedGoogleOpsCount(rest.length);
            const failedEntry: FailedGoogleOp = {
              ...op,
              status,
              errorMessage: err instanceof Error && err.message ? err.message : `خطأ ${status}`,
              failedAtMs: Date.now(),
            };
            const nextFailed = [...readGoogleFailedEdits().filter((f) => f.id !== op.id), failedEntry];
            writeGoogleFailedEdits(nextFailed);
            setFailedGoogleOps(nextFailed);
            continue;
          }
          break;
        }
      }
      if (done > 0) p.showToast(`✓ رجع النت — اتنفذ ${done} تعديل محفوظ في Google`, 'success');
    } finally {
      flushingQueueRef.current = false;
    }
  }, [p.authUser, p.needsAuth, p.googleLinkState, p.executeCalendarActionsNow, p.executeTaskActionsNow, p.showToast]);

  useEffect(() => {
    void flushQueue();
    const onOnlineOrToken = () => { void flushQueue(); };
    window.addEventListener('online', onOnlineOrToken);
    window.addEventListener('dayrhythm:google-token-refreshed', onOnlineOrToken);
    return () => {
      window.removeEventListener('online', onOnlineOrToken);
      window.removeEventListener('dayrhythm:google-token-refreshed', onOnlineOrToken);
    };
  }, [flushQueue]);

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
      p.showToast(snap.kind === 'task' ? 'تعذر استرجاع المهمة' : 'تعذر الاسترجاع — تأكد من الاتصال بحساب Google', 'error');
    }
  }, [p.activeTimeZone, handleExecuteCalendarActions, handleExecuteTaskActions, p.lastDeletedWorkspaceItem, p.restoredOpIdsRef, p.setLastDeletedWorkspaceItem, p.showToast]);

  return {
    queuedGoogleOpsCount, failedGoogleOps, dismissFailedGoogleOp, retryFailedGoogleOp,
    handleExecuteCalendarActions, handleExecuteTaskActions, handleUndoWorkspaceDelete,
  };
}

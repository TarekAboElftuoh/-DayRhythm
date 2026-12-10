import { useCallback } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  DeletedWorkspaceSnapshot,
  GoogleTaskItem,
  GoogleTaskList,
  SharedChangelogEntry,
  TaskActionProposal,
  TaskExecutionResult,
} from '../types/dayrhythm';
import type { EmitCrossDeviceSync } from '../types/appTypes';
import { getOrRefreshCalendarAccessToken } from '../services/googleCalendarAuth';
import { apiFetchJson } from '../services/api/transport';
import { getFirebaseIdToken } from '../services/firebaseIdToken';
import { resolveTaskActionTargets } from '../utils/appHelpers/googleActions';
import { executeTasksDirect } from './googleWorkspaceDirect';
import { cancelTargetAlarms } from './useAlertSnoozeHandler';

export interface UseTaskActionExecutorParams {
  googleTasks: GoogleTaskItem[];
  googleTaskLists: GoogleTaskList[];
  firebaseUser: User | null;
  clientIdRef: React.MutableRefObject<string>;
  recentlyCreatedTaskIdsRef: React.MutableRefObject<Set<string>>;
  setGoogleTasks: React.Dispatch<React.SetStateAction<GoogleTaskItem[]>>;
  setLastDeletedWorkspaceItem: React.Dispatch<React.SetStateAction<DeletedWorkspaceSnapshot | null>>;
  handleWorkspaceUnauthorized: () => void;
  fetchGoogleTasks: (tokenOverride?: string) => Promise<void>;
  emitCrossDeviceSync: EmitCrossDeviceSync;
  appendChangelog: (device: SharedChangelogEntry['device'], noteAr: string, noteEn: string) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

/** @deprecated Google queue drain only. */
export function useTaskActionExecutor(p: UseTaskActionExecutorParams) {
  const executeTaskActionsNow = useCallback(
    async (
      taskActions: TaskActionProposal[],
      options?: { isUndoRestore?: boolean; alreadyResolved?: boolean }
    ): Promise<{ googleSynced: boolean; results: TaskExecutionResult[] }> => {
      if (taskActions.length === 0) return { googleSynced: false, results: [] };
      if (!options?.isUndoRestore && !options?.alreadyResolved) {
        taskActions = resolveTaskActionTargets(taskActions, p.googleTasks);
      }
      const token = await getOrRefreshCalendarAccessToken();
      if (!token) throw Object.assign(new Error('يرجى تسجيل الدخول بحساب Google لتنفيذ تعديلات Google Tasks.'), { status: 401 });

      const deleteAct = taskActions.find((a) => a.operation === 'delete' && a.taskId);
      let undoSnap: DeletedWorkspaceSnapshot | undefined;
      if (deleteAct) {
        const existingTk = p.googleTasks.find((tk) => tk.id === deleteAct.taskId);
        undoSnap = {
          opId: `del_tk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'task',
          title: existingTk?.title || deleteAct.title,
          taskListId: existingTk?.taskListId || deleteAct.taskListId || '@default',
          notes: existingTk?.notes || '',
          dueDateIso: existingTk?.due ? existingTk.due.slice(0, 10) : undefined,
          deletedAtMs: Date.now(),
        };
        const deleteIds = new Set(taskActions.filter((a) => a.operation === 'delete' && a.taskId).map((a) => a.taskId!));
        if (deleteIds.size > 0) p.setGoogleTasks((prev) => prev.filter((tk) => !deleteIds.has(tk.id)));
      }
      taskActions.forEach((a) => {
        if ((a.operation === 'delete' || a.operation === 'complete') && a.taskId) cancelTargetAlarms({ taskId: a.taskId });
      });

      let results: TaskExecutionResult[] = [];
      try {
        const firebaseIdToken = await getFirebaseIdToken();
        if (!firebaseIdToken) throw new Error('Firebase session missing');
        const { ok, status, data } = await apiFetchJson<{ results?: TaskExecutionResult[]; error?: string }>(
          '/api/tasks/execute',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              'X-Firebase-Id-Token': firebaseIdToken,
              ...(p.firebaseUser?.uid ? { 'x-user-uid': p.firebaseUser.uid } : {}),
              'x-client-id': p.clientIdRef.current,
            },
            body: JSON.stringify({ taskActions, undoSnapshot: undoSnap }),
          }
        );
        if (!ok) {
          if (status === 401) {
            p.handleWorkspaceUnauthorized();
            p.showToast('انتهت جلسة مزامنة Google Tasks — اضغط «تجديد ربط Google الآن» في الأعلى', 'warning');
          }
          await p.fetchGoogleTasks(token);
          throw Object.assign(new Error(data.error || 'تعذر تنفيذ التعديلات على Google Tasks.'), { status });
        }
        results = Array.isArray(data.results) ? data.results : [];
      } catch {
        results = await executeTasksDirect(taskActions, token, p.handleWorkspaceUnauthorized, p.showToast);
      }

      const createdItems: GoogleTaskItem[] = [];
      for (const act of taskActions) {
        if (act.operation === 'create') {
          const resItem = results.find((r) => r.operation === 'create' && r.title === act.title);
          const createdId = resItem?.id || `task_${Date.now()}`;
          createdItems.push({
            id: createdId,
            taskListId: act.taskListId || '@default',
            taskListTitle: p.googleTaskLists.find((l) => l.id === act.taskListId)?.title || 'المهام',
            title: act.title,
            notes: act.notes || '',
            status: 'needsAction',
            due: act.dueDateIso ? `${act.dueDateIso}T00:00:00.000Z` : undefined,
          });
          p.recentlyCreatedTaskIdsRef.current.add(createdId);
        }
      }
      if (createdItems.length > 0) {
        p.setGoogleTasks((prev) => {
          const newIds = new Set(createdItems.map((c) => c.id));
          return [...prev.filter((t) => !newIds.has(t.id)), ...createdItems];
        });
        setTimeout(() => createdItems.forEach((c) => p.recentlyCreatedTaskIdsRef.current.delete(c.id)), 30_000);
      }

      await p.fetchGoogleTasks(token);
      if (undoSnap) p.setLastDeletedWorkspaceItem(undoSnap);
      p.emitCrossDeviceSync('tasks', options?.isUndoRestore ? 'undo_restore' : deleteAct ? 'delete' : 'update', undoSnap);
      p.appendChangelog('Gemini API', `تحديث ${results.length} مهمة في Google Tasks الحقيقي`, `Updated ${results.length} tasks in Google Tasks`);
      p.showToast(
        options?.isUndoRestore
          ? '↩️ تم استرجاع المهمة ومزامنتها على جميع أجهزتك ✓'
          : deleteAct
            ? 'تم حذف المهمة ومزامنتها فوراً — يمكنك التراجع الآن ✓'
            : `تم تحديث Google Tasks بنجاح (${results.length} عمليات) ✓`
      );
      return { googleSynced: true, results };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.appendChangelog, p.emitCrossDeviceSync, p.fetchGoogleTasks, p.firebaseUser?.uid, p.googleTaskLists, p.googleTasks, p.handleWorkspaceUnauthorized, p.showToast]
  );

  return { executeTaskActionsNow };
}

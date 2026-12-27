import type { Express } from 'express';
import type { TaskActionProposal } from '../config';
import { requireFirebaseIdTokenHeader } from '../security';
import { emitUserSync, requireBearerAuthHeader } from './workspaceShared';

// Google Tasks HTTP routes. Gemini proposes, the user confirms, these execute.
export function registerTasksRoutes(app: Express): void {
  // 2b. Read user's real Google Tasks lists and tasks via Tasks REST API
  app.get('/api/tasks', requireFirebaseIdTokenHeader, async (req, res) => {
    try {
      const authHeader = requireBearerAuthHeader(
        req,
        res,
        'يرجى تسجيل الدخول بحساب جوجل لعرض Google Tasks.'
      );
      if (!authHeader) return;

      const listsRes = await fetch(
        'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=20',
        { headers: { Authorization: authHeader } }
      );
      if (listsRes.status === 401 || listsRes.status === 403) {
        const errData = await listsRes.json().catch(() => ({}));
        res.status(listsRes.status).json({
          error:
            (errData as { error?: { message?: string } })?.error?.message ||
            'يرجى إعادة تسجيل الدخول لمنح صلاحية Google Tasks.',
        });
        return;
      }

      const listsJson = (await listsRes.json()) as {
        items?: Array<{ id?: string; title?: string }>;
      };
      const taskLists = (listsJson.items ?? [])
        .filter((l) => Boolean(l.id) && l.title !== '[DayRhythm Sync Vault]')
        .slice(0, 6)
        .map((l) => ({
          id: String(l.id),
          title: String(l.title ?? 'مهامي'),
        }));

      const fetchedTasks = await Promise.allSettled(
        taskLists.map(async (list) => {
          const tRes = await fetch(
            `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(list.id)}/tasks?showCompleted=true&showHidden=false&maxResults=100`,
            { headers: { Authorization: authHeader } }
          );
          if (!tRes.ok) return [];
          const tJson = (await tRes.json()) as {
            items?: Array<{
              id?: string;
              title?: string;
              notes?: string;
              status?: string;
              due?: string;
              completed?: string;
              updated?: string;
            }>;
          };
          return (tJson.items ?? [])
            .filter((t) => Boolean(t.id && t.title) && t.title !== 'sync_state')
            .map((t) => ({
              id: String(t.id),
              taskListId: list.id,
              taskListTitle: list.title,
              title: String(t.title ?? ''),
              notes: t.notes ? String(t.notes) : undefined,
              status: (t.status === 'completed' ? 'completed' : 'needsAction') as
                | 'needsAction'
                | 'completed',
              due: t.due ? String(t.due) : undefined,
              completed: t.completed ? String(t.completed) : undefined,
              updated: t.updated ? String(t.updated) : undefined,
            }));
        })
      );

      const tasks = fetchedTasks.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      res.json({ taskLists, tasks });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'خطأ في قراءة Google Tasks.';
      res.status(500).json({ error: msg });
    }
  });

  // 2c. Execute user-confirmed Google Tasks mutations via Tasks REST API
  app.post('/api/tasks/execute', requireFirebaseIdTokenHeader, async (req, res) => {
    try {
      const authHeader = requireBearerAuthHeader(
        req,
        res,
        'يرجى تسجيل الدخول بحساب جوجل لتعديل Google Tasks.'
      );
      if (!authHeader) return;

      const { taskActions } = (req.body ?? {}) as { taskActions?: TaskActionProposal[] };
      if (!Array.isArray(taskActions) || taskActions.length === 0) {
        res.status(400).json({ error: 'لا توجد تعديلات للمهام لتنفيذها.' });
        return;
      }

      const results: Array<{
        title: string;
        operation: string;
        status: string;
        id?: string;
        taskListId?: string;
      }> = [];

      for (const act of taskActions) {
        const listId = act.taskListId || '@default';
        const op = act.operation;

        if (op === 'create') {
          const payload: Record<string, string> = { title: act.title };
          if (act.notes) payload.notes = act.notes;
          if (act.dueDateIso && /^\d{4}-\d{2}-\d{2}$/.test(act.dueDateIso)) {
            payload.due = `${act.dueDateIso}T09:00:00.000Z`;
          }
          const createRes = await fetch(
            `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks`,
            {
              method: 'POST',
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(payload),
            }
          );
          const created = (await createRes.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
          if (!createRes.ok) {
            throw new Error(created?.error?.message || 'تعذر إنشاء المهمة في Google Tasks.');
          }
          results.push({
            title: act.title,
            operation: op,
            status: 'created',
            id: created.id,
            taskListId: listId,
          });
        } else if (op === 'delete' && act.taskId) {
          const delRes = await fetch(
            `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(act.taskId)}`,
            {
              method: 'DELETE',
              headers: { Authorization: authHeader },
            }
          );
          if (!delRes.ok && delRes.status !== 404) {
            throw new Error('تعذر حذف المهمة من Google Tasks.');
          }
          results.push({
            title: act.title,
            operation: op,
            status: 'deleted',
            id: act.taskId,
            taskListId: listId,
          });
        } else if (act.taskId) {
          const patchPayload: Record<string, unknown> = {};
          if (op === 'complete') {
            patchPayload.status = 'completed';
          } else if (op === 'reopen') {
            patchPayload.status = 'needsAction';
            patchPayload.completed = null;
          } else {
            if (act.title) patchPayload.title = act.title;
            if (act.notes !== undefined) patchPayload.notes = act.notes;
            if (act.dueDateIso && /^\d{4}-\d{2}-\d{2}$/.test(act.dueDateIso)) {
              patchPayload.due = `${act.dueDateIso}T09:00:00.000Z`;
            }
          }
          const patchRes = await fetch(
            `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(act.taskId)}`,
            {
              method: 'PATCH',
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(patchPayload),
            }
          );
          const patched = (await patchRes.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
          if (!patchRes.ok) {
            throw new Error(patched?.error?.message || 'تعذر تحديث المهمة في Google Tasks.');
          }
          results.push({
            title: act.title,
            operation: op,
            status: op === 'complete' ? 'completed' : op === 'reopen' ? 'reopened' : 'updated',
            id: patched.id ?? act.taskId,
            taskListId: listId,
          });
        }
      }

      const opId = emitUserSync(
        req,
        res,
        'tasks',
        taskActions[0]?.operation ?? 'mutate',
        'tsk'
      );

      res.json({ ok: true, opId, results });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'تعذر تعديل Google Tasks.';
      res.status(500).json({ error: msg });
    }
  });
}

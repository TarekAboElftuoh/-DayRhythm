import { useCallback } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  CalendarActionProposal,
  CalendarExecutionResult,
  DeletedWorkspaceSnapshot,
  GoogleCalendarEventItem,
  ScheduleBlock,
  SharedChangelogEntry,
} from '../types/dayrhythm';
import type { EmitCrossDeviceSync } from '../types/appTypes';
import { getOrRefreshCalendarAccessToken } from '../services/googleCalendarAuth';
import { calendarWriteToken } from './googleWriteToken';
import { apiFetchJson } from '../services/api/transport';
import { getFirebaseIdToken } from '../services/firebaseIdToken';
import { computeEventRangeInTimeZone, getDateIsoInTimeZone, parseIsoToTimeZoneInfo } from '../engines/prayerEngine';
import { completedKey } from '../utils/completedStore';
import { resolveCalendarActionTargets } from '../utils/appHelpers/googleActions';
import { executeCalendarDirect } from './googleWorkspaceDirect';
import { applySyncedCalendarUpdates } from './applyQueuedCalendarActions';
import { applyOfflineActionsToBlocks } from './applyOfflineActionsHelper';
import { cancelTargetAlarms } from './useAlertSnoozeHandler';
import { setEventOverlap } from '../engines/rhythm/eventOverlapPrefs';

export interface UseCalendarActionExecutorParams {
  activeTimeZone: string;
  calendarEvents: GoogleCalendarEventItem[];
  firebaseUser: User | null;
  clientIdRef: React.MutableRefObject<string>;
  recentlyCreatedEventIdsRef: React.MutableRefObject<Set<string>>;
  acknowledgedBlockIdsRef: React.MutableRefObject<Set<string>>;
  setOfflineBlocks: React.Dispatch<React.SetStateAction<ScheduleBlock[]>>;
  setCalendarEvents: React.Dispatch<React.SetStateAction<GoogleCalendarEventItem[]>>;
  setCompletedOverrides: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setLastDeletedWorkspaceItem: React.Dispatch<React.SetStateAction<DeletedWorkspaceSnapshot | null>>;
  handleWorkspaceUnauthorized: () => void;
  fetchCalendarEvents: (tokenOverride?: string) => Promise<void>;
  emitCrossDeviceSync: EmitCrossDeviceSync;
  appendChangelog: (device: SharedChangelogEntry['device'], noteAr: string, noteEn: string) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useCalendarActionExecutor(p: UseCalendarActionExecutorParams) {
  const handleApplyOfflineActions = useCallback(
    (actions: CalendarActionProposal[]) => {
      p.setOfflineBlocks((prev) => applyOfflineActionsToBlocks(prev, actions));
    },
    [p.setOfflineBlocks]
  );

  const executeCalendarActionsNow = useCallback(
    async (
      actions: CalendarActionProposal[],
      options?: { isUndoRestore?: boolean; alreadyResolved?: boolean; silent?: true }
    ): Promise<{ googleSynced: boolean; results: CalendarExecutionResult[] }> => {
      if (actions.length === 0) return { googleSynced: false, results: [] };
      if (!options?.isUndoRestore && !options?.alreadyResolved) {
        actions = resolveCalendarActionTargets(actions, p.calendarEvents);
      }
      // Resolved before the optimistic delete below, so a blocked write changes nothing.
      const notify = options?.silent ? () => {} : p.showToast;
      const signedIn = Boolean(p.firebaseUser);
      let token: string | null;
      try {
        token = await calendarWriteToken(actions, getOrRefreshCalendarAccessToken, notify, { signedIn });
      } catch (err) {
        if (signedIn && (err as { status?: number } | null)?.status === 401) {
          p.handleWorkspaceUnauthorized();
        }
        throw err;
      }
      let results: CalendarExecutionResult[] = [];
      let googleSynced = false;

      const deleteAct = actions.find((a) => a.operation === 'delete' && a.eventId);
      let undoSnap: DeletedWorkspaceSnapshot | undefined;
      let deletedBackup: GoogleCalendarEventItem[] = [];
      if (deleteAct) {
        const existingEv = p.calendarEvents.find((e) => e.id === deleteAct.eventId);
        const startInfo = existingEv?.start ? parseIsoToTimeZoneInfo(existingEv.start, p.activeTimeZone) : null;
        let durationMinutes = 0;
        if (existingEv?.start && existingEv?.end && !existingEv.isAllDay) {
          const diff = Math.round((new Date(existingEv.end).getTime() - new Date(existingEv.start).getTime()) / 60_000);
          durationMinutes = diff <= 1 ? 0 : Math.min(720, Math.max(0, diff));
        }
        const h24 = startInfo ? Math.floor(startInfo.minutesSinceMidnight / 60) : 9;
        const m24 = startInfo ? startInfo.minutesSinceMidnight % 60 : 0;
        undoSnap = {
          opId: `del_ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'event',
          title: existingEv?.summary || deleteAct.title,
          calendarId: existingEv?.calendarId || deleteAct.calendarId || 'primary',
          dateIso: startInfo?.dateIso || getDateIsoInTimeZone(p.activeTimeZone),
          startTime24: `${String(h24).padStart(2, '0')}:${String(m24).padStart(2, '0')}`,
          durationMinutes,
          description: existingEv?.description || '',
          deletedAtMs: Date.now(),
        };
        const deleteIds = new Set(actions.filter((a) => a.operation === 'delete' && a.eventId).map((a) => a.eventId!));
        if (deleteIds.size > 0) {
          deletedBackup = p.calendarEvents.filter((ev) => deleteIds.has(ev.id));
          p.setCalendarEvents((prev) => prev.filter((ev) => !deleteIds.has(ev.id)));
          actions.filter((a) => a.operation === 'delete' && a.eventId).forEach((a) => {
            const bId = `gcal_${a.calendarId || 'primary'}_${a.eventId}`;
            p.acknowledgedBlockIdsRef.current.add(bId);
            cancelTargetAlarms({ blockId: bId });
            p.emitCrossDeviceSync('alarm_dismiss', 'event_deleted', undefined, { blockId: bId, alertId: bId });
          });
        }
      }

      if (token) {
        let serverHandled = false;
        try {
          if (options?.silent && actions.every((act) => (act.operation === 'update' || act.operation === 'shift') && act.eventId)) {
            results = await executeCalendarDirect(actions, token, p.activeTimeZone, p.handleWorkspaceUnauthorized);
            if (results.length !== actions.length) throw new Error('تعذر تحديث الحدث في Google Calendar.');
            serverHandled = true;
          } else try {
            const firebaseIdToken = await getFirebaseIdToken();
            if (!firebaseIdToken) throw new Error('Firebase session missing');
            const { ok, status, data } = await apiFetchJson<{ results?: CalendarExecutionResult[]; error?: string }>(
              '/api/calendar/execute',
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                  'X-Firebase-Id-Token': firebaseIdToken,
                  ...(p.firebaseUser?.uid ? { 'x-user-uid': p.firebaseUser.uid } : {}),
                  'x-client-id': p.clientIdRef.current,
                  'x-time-zone': p.activeTimeZone,
                },
                body: JSON.stringify({ actions, undoSnapshot: undoSnap }),
              }
            );
            if (!ok) {
              if (status === 401) p.handleWorkspaceUnauthorized();
              await p.fetchCalendarEvents(token);
              throw Object.assign(new Error(data.error || 'تعذر تنفيذ التعديلات على Google Calendar.'), { status });
            }
            results = Array.isArray(data.results) ? data.results : [];
            serverHandled = true;
          } catch {
            results = await executeCalendarDirect(actions, token, p.activeTimeZone, p.handleWorkspaceUnauthorized);
            serverHandled = true;
          }
        } catch (execErr) {
          if (deletedBackup.length > 0) {
            p.setCalendarEvents((prev) => {
              const existing = new Set(prev.map((e) => e.id));
              return [...prev, ...deletedBackup.filter((e) => !existing.has(e.id))].sort((a, b) => a.start.localeCompare(b.start));
            });
          }
          throw execErr;
        }

        if (serverHandled) {
          googleSynced = true;
          const createdItems: GoogleCalendarEventItem[] = [];
          for (const act of actions) {
            if (act.operation === 'create' && act.dateIso && act.startTime24) {
              const resItem = results.find((r) => r.operation === 'create' && r.title === act.title);
              const { startDateTime, endDateTime } = computeEventRangeInTimeZone(
                act.dateIso, act.startTime24, act.durationMinutes, p.activeTimeZone
              );
              const createdId = resItem?.id || `created_${Date.now()}`;
              if (act.allowOverlap) setEventOverlap(createdId, true);
              createdItems.push({
                id: createdId, calendarId: act.calendarId || 'primary', summary: act.title,
                description: act.description || '', start: startDateTime, end: endDateTime, isAllDay: false, htmlLink: resItem?.htmlLink,
              });
              p.recentlyCreatedEventIdsRef.current.add(createdId);
            }
          }
          if (createdItems.length > 0) {
            p.setCalendarEvents((prev) => {
              const newIds = new Set(createdItems.map((c) => c.id));
              return [...prev.filter((e) => !newIds.has(e.id)), ...createdItems].sort((a, b) => a.start.localeCompare(b.start));
            });
            setTimeout(() => createdItems.forEach((c) => p.recentlyCreatedEventIdsRef.current.delete(c.id)), 30_000);
          }
          for (const act of actions) {
            if (act.eventId) {
              const bId = `gcal_${act.calendarId || 'primary'}_${act.eventId}`;
              p.acknowledgedBlockIdsRef.current.delete(bId);
              const key = completedKey(getDateIsoInTimeZone(p.activeTimeZone), bId);
              p.setCompletedOverrides((prev) => {
                if (!prev[key]) return prev;
                const next = { ...prev };
                delete next[key];
                return next;
              });
            }
          }
          await p.fetchCalendarEvents(token);
          if (options?.silent) {
            p.setCalendarEvents((prev) => applySyncedCalendarUpdates(prev, actions, p.activeTimeZone));
          }
        }

        if (undoSnap) p.setLastDeletedWorkspaceItem(undoSnap);
        p.emitCrossDeviceSync('calendar', options?.isUndoRestore ? 'undo_restore' : deleteAct ? 'delete' : 'update', undoSnap);
        p.appendChangelog('Gemini API', `تحديث ${results.length} حدثاً في Google Calendar الحقيقي`, `Updated ${results.length} events in Google Calendar`);
        // A deletion already shows the undo pill.
        if (options?.isUndoRestore || !undoSnap) notify(
          options?.isUndoRestore
            ? '↩️ تم استرجاع الحدث ومزامنته على جميع أجهزتك ✓'
            : `تمت المزامنة مع Google Calendar (${results.length} عمليات) ✓`
        );
      } else {
        handleApplyOfflineActions(actions);
        notify('تم التطبيق في وضع المعاينة (سجّل الدخول بحساب Google للتنفيذ في تقويمك).', 'warning');
      }
      return { googleSynced, results };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.activeTimeZone, p.appendChangelog, p.calendarEvents, p.emitCrossDeviceSync, p.fetchCalendarEvents, p.firebaseUser?.uid, handleApplyOfflineActions, p.handleWorkspaceUnauthorized, p.showToast]
  );

  return { handleApplyOfflineActions, executeCalendarActionsNow };
}

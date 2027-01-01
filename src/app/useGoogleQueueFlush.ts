import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type { CalendarActionProposal, CalendarExecutionResult } from '../types/dayrhythm';
import { getCalendarAccessToken, getOrRefreshCalendarAccessToken } from '../services/googleCalendarAuth';
import type { GoogleLinkState } from '../services/googleOfflineAccess';
import { workspaceActionCopy as copy } from './workspaceActionCopy';
import { finishRelays, relayQueuedCalendar } from './calendarRelay';
import { calendarQueueOp, repairLegacyCalendarQueue } from './coalesceCalendarQueue';
import {
  type FailedGoogleOp,
  getErrorHttpStatus,
  isAuthFailure,
  isNetworkFailure,
  readGoogleFailedEdits,
  readGoogleOfflineQueue,
  writeGoogleFailedEdits,
  writeGoogleOfflineQueue,
} from '../utils/appHelpers/googleActions';

export interface FlushOutcome {
  synced: number;
  failed: number;
  stopReason: 'none' | 'offline' | 'auth' | 'network' | 'busy';
}

export interface UseGoogleQueueFlushParams {
  authUser: User | null;
  needsAuth: boolean;
  googleLinkState: GoogleLinkState;
  onWorkspaceOnline?: () => void;
  onReconnectGoogle?: () => Promise<void>;
  setQueuedGoogleOpsCount: React.Dispatch<React.SetStateAction<number>>;
  setFailedGoogleOps: React.Dispatch<React.SetStateAction<FailedGoogleOp[]>>;
  executeCalendarActionsNow: (
    actions: CalendarActionProposal[],
    options?: { alreadyResolved?: boolean; canWrite?: () => boolean; onWriteAttempt?: () => void }
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[] }>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useGoogleQueueFlush(p: UseGoogleQueueFlushParams) {
  const [isFlushingGoogleOps, setIsFlushingGoogleOps] = useState(false);
  const [pendingQueueError, setPendingQueueError] = useState('');
  const flushingQueueRef = useRef(false);
  const inFlightOpId = useRef<string | null>(null);

  const flushQueue = useCallback(async (options?: { force?: boolean; retryNow?: boolean }): Promise<FlushOutcome> => {
    if (!p.authUser || p.needsAuth) return { synced: 0, failed: 0, stopReason: 'auth' };
    if (flushingQueueRef.current) return { synced: 0, failed: 0, stopReason: 'busy' };
    const isOffline = () => navigator.onLine === false;
    if (isOffline()) return { synced: 0, failed: 0, stopReason: 'offline' };

    const pending = readGoogleOfflineQueue();
    const calendarOps = pending.filter((op) => calendarQueueOp(op) && op.actions.length > 0);
    const queue = repairLegacyCalendarQueue(calendarOps);
    if (queue !== calendarOps || queue.length !== pending.length) {
      writeGoogleOfflineQueue(queue);
      p.setQueuedGoogleOpsCount(queue.length);
    }
    if (queue.length === 0) {
      setPendingQueueError('');
      return { synced: 0, failed: 0, stopReason: 'none' };
    }

    const cached = getCalendarAccessToken();
    const token =
      cached ||
      (options?.force || p.googleLinkState === 'online' ? await getOrRefreshCalendarAccessToken({ retryNow: options?.retryNow }) : null);
    if (!token) {
      // No session here and no way to renew it: let the phone write the edits.
      relayQueuedCalendar();
      p.setQueuedGoogleOpsCount(readGoogleOfflineQueue().length);
    }
    if (!token || flushingQueueRef.current) {
      return { synced: 0, failed: 0, stopReason: token ? 'busy' : 'auth' };
    }
    if (p.googleLinkState !== 'online') p.onWorkspaceOnline?.();

    flushingQueueRef.current = true;
    setIsFlushingGoogleOps(true);
    let done = 0;
    let failed = 0;
    let stopReason: FlushOutcome['stopReason'] = 'none';
    try {
      // Re-read before each write: the token wait may have outlived the first read, and edits saved
      // while this runs are sent in the same pass.
      const tried = new Set<string>();
      for (;;) {
        if (isOffline()) { stopReason = 'offline'; break; }
        let current = readGoogleOfflineQueue();
        const op = current.find((q) => calendarQueueOp(q) && !tried.has(q.id));
        if (!op || !calendarQueueOp(op)) break;
        const hasCreate = op.actions.some((a) => a.operation === 'create');
        // Each insert must still be cancellable while earlier writes are waiting on Google.
        if (hasCreate && op.actions.length > 1) {
          current = current.flatMap((q) => q === op
            ? op.actions.map((a) => ({ ...op, id: `q_${crypto.randomUUID()}`, actions: [a] }))
            : [q]);
          writeGoogleOfflineQueue(current);
          p.setQueuedGoogleOpsCount(current.length);
          continue;
        }
        tried.add(op.id);
        inFlightOpId.current = op.id;
        try {
          const canWrite = hasCreate ? () => readGoogleOfflineQueue().some((q) => q.id === op.id) : undefined;
          const onWriteAttempt = op.createAttempted === false ? () => {
            const latest = readGoogleOfflineQueue();
            writeGoogleOfflineQueue(latest.map((q) => q.id === op.id ? { ...q, createAttempted: true } : q));
          } : undefined;
          const result = await p.executeCalendarActionsNow(op.actions, canWrite
            ? { alreadyResolved: true, canWrite, onWriteAttempt } : { alreadyResolved: true });
          if (result.googleSynced) done += 1;
          const rest = readGoogleOfflineQueue().filter((q) => q.id !== op.id);
          writeGoogleOfflineQueue(rest);
          p.setQueuedGoogleOpsCount(rest.length);
          if (result.googleSynced) finishRelays([op], rest);
        } catch (err: unknown) {
          const status = getErrorHttpStatus(err);
          if (isNetworkFailure(err)) { stopReason = 'network'; break; }
          if (isAuthFailure(err) || status === 401) { stopReason = 'auth'; break; }
          if (status === 429 || (status !== undefined && status >= 500)) { stopReason = 'network'; break; }
          const pending = readGoogleOfflineQueue();
          const rejected = pending.find((q) => q.id === op.id);
          if (!rejected) continue;
          const rest = pending.filter((q) => q.id !== op.id);
          writeGoogleOfflineQueue(rest);
          p.setQueuedGoogleOpsCount(rest.length);
          const failedEntry: FailedGoogleOp = {
            ...rejected,
            status: status ?? 0,
            errorMessage: err instanceof Error && err.message ? err.message : `خطأ ${status ?? 0}`,
            failedAtMs: Date.now(),
          };
          const nextFailed = [...readGoogleFailedEdits().filter((f) => f.id !== op.id), failedEntry];
          writeGoogleFailedEdits(nextFailed);
          p.setFailedGoogleOps(nextFailed);
          failed += 1;
        }
      }
      if (done > 0) p.showToast(copy.synced(done), 'success');
      if (stopReason === 'none') setPendingQueueError('');
      if (stopReason === 'auth') relayQueuedCalendar();
      return { synced: done, failed, stopReason };
    } finally {
      inFlightOpId.current = null;
      flushingQueueRef.current = false;
      setIsFlushingGoogleOps(false);
    }
  }, [
    p.authUser, p.needsAuth, p.googleLinkState, p.onWorkspaceOnline,
    p.executeCalendarActionsNow, p.setQueuedGoogleOpsCount, p.setFailedGoogleOps, p.showToast,
  ]);

  useEffect(() => {
    void flushQueue();
    const onWake = () => { void flushQueue(); };
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') void flushQueue();
    };
    window.addEventListener('online', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('dayrhythm:google-token-refreshed', onWake);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('dayrhythm:google-token-refreshed', onWake);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
  }, [flushQueue]);

  const handleSyncPendingGoogleOps = useCallback(async () => {
    if (flushingQueueRef.current) return;
    setPendingQueueError('');
    if (navigator.onLine === false) {
      setPendingQueueError('لا يوجد اتصال بالإنترنت — ستُزامن عند عودة الاتصال');
      return;
    }
    let token = getCalendarAccessToken() || (await getOrRefreshCalendarAccessToken({ retryNow: true }));
    if (!token) {
      if (!p.onReconnectGoogle) {
        setPendingQueueError('انتهت جلسة Google — أعد الربط من الإعدادات');
        return;
      }
      setIsFlushingGoogleOps(true);
      try {
        await p.onReconnectGoogle();
      } catch (err: unknown) {
        setPendingQueueError(err instanceof Error && err.message ? err.message : 'تعذر تجديد جلسة Google الآن');
        setIsFlushingGoogleOps(false);
        return;
      }
      setIsFlushingGoogleOps(false);
      token = getCalendarAccessToken();
      if (!token) {
        setPendingQueueError('انتهت جلسة Google — أكمل تسجيل الدخول لمزامنة التعديلات');
        return;
      }
    }
    const res = await flushQueue({ force: true });
    if (res.stopReason === 'auth') setPendingQueueError('انتهت جلسة Google — اضغط مرة أخرى لإعادة الربط');
    else if (res.stopReason === 'offline') setPendingQueueError('لا يوجد اتصال بالإنترنت — حاول بعد عودة الاتصال');
    else if (res.stopReason === 'network') setPendingQueueError('تعذر الاتصال بـ Google حالياً — حاول مرة أخرى');
    else if (res.failed > 0) setPendingQueueError(`تعذرت مزامنة ${res.failed} تعديل — راجع التفاصيل أدناه`);
    else setPendingQueueError('');
  }, [flushQueue, p.onReconnectGoogle]);

  return { flushQueue, inFlightOpId, isFlushingGoogleOps, pendingQueueError, handleSyncPendingGoogleOps };
}

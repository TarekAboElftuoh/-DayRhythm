import type { User } from 'firebase/auth';
import type { CalendarActionProposal, CalendarExecutionResult, DeletedWorkspaceSnapshot } from '../types/dayrhythm';
import { apiFetchJson, hasSameOriginBackend } from '../services/api/transport';
import { getFirebaseIdToken } from '../services/firebaseIdToken';
import { executeCalendarDirect } from './googleWorkspaceDirect';

interface CalendarWriteRequest {
  actions: CalendarActionProposal[];
  token: string;
  timeZone: string;
  user: User | null;
  clientId: string;
  silent?: boolean;
  undoSnapshot?: DeletedWorkspaceSnapshot;
  onUnauthorized: () => void;
  canWrite?: () => boolean;
  onWriteAttempt?: () => void;
}

/**
 * Gives every create its Google id before the first attempt. A retry after a lost reply then hits the same
 * event (409) instead of adding a second one. Dashless hex is valid base32hex, as events.insert requires.
 */
export function withClientEventIds(actions: CalendarActionProposal[]): CalendarActionProposal[] {
  return actions.map((a) => a.operation === 'create' && !a.clientEventId
    ? { ...a, clientEventId: crypto.randomUUID().replace(/-/g, '') }
    : a);
}

async function sendViaBackend(req: CalendarWriteRequest): Promise<CalendarExecutionResult[] | null> {
  try {
    const firebaseIdToken = await getFirebaseIdToken();
    if (!firebaseIdToken || req.canWrite?.() === false) return null;
    req.onWriteAttempt?.();
    const { ok, data } = await apiFetchJson<{ results?: CalendarExecutionResult[] }>('/api/calendar/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${req.token}`,
        'X-Firebase-Id-Token': firebaseIdToken,
        ...(req.user?.uid ? { 'x-user-uid': req.user.uid } : {}),
        'x-client-id': req.clientId,
        'x-time-zone': req.timeZone,
      },
      body: JSON.stringify({ actions: req.actions, undoSnapshot: req.undoSnapshot }),
    });
    return ok ? (Array.isArray(data.results) ? data.results : []) : null;
  } catch {
    return null;
  }
}

/** The APK, EXE and hosted app have no backend: they go to Google at once, with no Firebase token lookup first. */
export async function sendCalendarWrites(req: CalendarWriteRequest): Promise<CalendarExecutionResult[]> {
  const silentPatch = req.silent && req.actions.every((a) => (a.operation === 'update' || a.operation === 'shift') && a.eventId);
  if (!silentPatch && !req.actions.some((a) => a.preserveTitle) && hasSameOriginBackend()) {
    const viaBackend = await sendViaBackend(req);
    if (viaBackend) return viaBackend;
  }
  if (req.canWrite?.() === false) return [];
  req.onWriteAttempt?.();
  const results = await executeCalendarDirect(req.actions, req.token, req.timeZone, req.onUnauthorized);
  if (silentPatch && results.length !== req.actions.length) throw new Error('تعذر تحديث الحدث في Google Calendar.');
  return results;
}

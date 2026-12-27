import type {
  CalendarActionProposal,
  CalendarExecutionResult,
} from '../types/dayrhythm';
import { computeEventRangeInTimeZone } from '../engines/prayerEngine';
import { GOOGLE_SESSION_EXPIRED_AR } from '../utils/appHelpers/googleActions';

function directError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

export async function executeCalendarDirect(
  actions: CalendarActionProposal[],
  token: string,
  activeTimeZone: string,
  handleWorkspaceUnauthorized: () => void
): Promise<CalendarExecutionResult[]> {
  const directResults: CalendarExecutionResult[] = [];
  for (const act of actions) {
    const calId = encodeURIComponent(act.calendarId || 'primary');
    if (act.operation === 'delete' && act.eventId) {
      const r = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${calId}/events/${encodeURIComponent(act.eventId)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      if (r.status === 401) {
        handleWorkspaceUnauthorized();
        throw directError(GOOGLE_SESSION_EXPIRED_AR, 401);
      }
      if (!r.ok && r.status !== 404 && r.status !== 410) {
        throw directError('تعذر حذف الحدث من Google Calendar.', r.status);
      }
      directResults.push({ operation: 'delete', title: act.title, status: 'deleted', id: act.eventId });
    } else if (act.operation === 'create' && act.dateIso && act.startTime24) {
      const { startDateTime, endDateTime } = computeEventRangeInTimeZone(
        act.dateIso, act.startTime24, act.durationMinutes, activeTimeZone
      );
      const validByDays = Array.isArray(act.byDays)
        ? act.byDays.filter((d) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].includes(d))
        : [];
      const recurrence =
        act.recurrenceRule === 'DAILY'
          ? ['RRULE:FREQ=DAILY']
          : act.recurrenceRule === 'WEEKLY'
            ? [validByDays.length > 0 ? `RRULE:FREQ=WEEKLY;BYDAY=${validByDays.join(',')}` : 'RRULE:FREQ=WEEKLY']
            : undefined;
      const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calId}/events`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(act.clientEventId ? { id: act.clientEventId } : {}),
          summary: act.title,
          description: act.description || '',
          start: { dateTime: startDateTime, timeZone: activeTimeZone },
          end: { dateTime: endDateTime, timeZone: activeTimeZone },
          ...(recurrence ? { recurrence } : {}),
        }),
      });
      if (r.status === 401) {
        handleWorkspaceUnauthorized();
        throw directError(GOOGLE_SESSION_EXPIRED_AR, 401);
      }
      if (r.status === 409 && act.clientEventId) {
        // An earlier attempt reached Google but its reply was lost.
        directResults.push({ operation: 'create', title: act.title, status: 'created', id: act.clientEventId });
        continue;
      }
      if (!r.ok) throw directError('تعذر إنشاء الحدث في Google Calendar.', r.status);
      const created = (await r.json()) as { id?: string; htmlLink?: string };
      directResults.push({ operation: 'create', title: act.title, status: 'created', id: created.id, htmlLink: created.htmlLink });
    } else if ((act.operation === 'update' || act.operation === 'shift') && act.eventId) {
      const body: Record<string, unknown> = act.preserveTitle ? {} : { summary: act.title };
      if (act.description !== undefined) body.description = act.description;
      if (act.dateIso && act.startTime24) {
        const { startDateTime, endDateTime } = computeEventRangeInTimeZone(
          act.dateIso, act.startTime24, act.durationMinutes, activeTimeZone
        );
        body.start = { dateTime: startDateTime, timeZone: activeTimeZone };
        body.end = { dateTime: endDateTime, timeZone: activeTimeZone };
      }
      const r = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${calId}/events/${encodeURIComponent(act.eventId)}`,
        {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      );
      if (r.status === 401) {
        handleWorkspaceUnauthorized();
        throw directError(GOOGLE_SESSION_EXPIRED_AR, 401);
      }
      if (!r.ok) throw directError('تعذر تحديث الحدث في Google Calendar.', r.status);
      const updated = (await r.json()) as { id?: string; htmlLink?: string };
      directResults.push({
        operation: act.operation, title: act.title, status: 'updated', id: updated.id || act.eventId, htmlLink: updated.htmlLink,
      });
    } else {
      throw directError('بيانات التعديل غير مكتملة.', 400);
    }
  }
  return directResults;
}

import type { Express } from 'express';
import {
  getGoogleCalendarClient,
  computeEventRange,
  safeTimeZone,
  TIME_ZONE_HEADER,
  type CalendarActionProposal,
} from './config';
import { fetchMergedCalendarEvents } from './calendarEvents';
import { findExactEventMatch } from './calendarMatch';
import { createRateLimiter, requireFirebaseIdTokenHeader } from './security';
import {
  emitUserSync,
  extractGoogleApiErrorStatus,
  requireBearerAuthHeader,
} from './routes/workspaceShared';

const calendarLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30, keyPrefix: 'calendar' });
export const MAX_CALENDAR_ACTIONS = 20;

// Google Calendar HTTP mutations. Gemini proposes, the user confirms, these execute.
export function registerCalendarRoutes(app: Express): void {
  app.get('/api/calendar/events', requireFirebaseIdTokenHeader, calendarLimiter.middleware, async (req, res) => {
    try {
      const authHeader = requireBearerAuthHeader(
        req,
        res,
        'يرجى تسجيل الدخول بحساب جوجل لعرض أحداث التقويم.'
      );
      if (!authHeader) return;

      const { calendars, events } = await fetchMergedCalendarEvents(authHeader);
      res.json({ calendars, events });
    } catch (err: unknown) {
      const status = extractGoogleApiErrorStatus(err);
      console.error('[calendar] read failed:', err);
      res.status(status).json({ error: 'خطأ في قراءة Google Calendar.' });
    }
  });

  // 2. Execute user-confirmed Google Calendar mutations via @googleapis/calendar
  app.post('/api/calendar/execute', requireFirebaseIdTokenHeader, calendarLimiter.middleware, async (req, res) => {
    try {
      const authHeader = requireBearerAuthHeader(
        req,
        res,
        'يرجى تسجيل الدخول بحساب جوجل لتنفيذ التعديلات على التقويم.'
      );
      if (!authHeader) return;

      const { actions } = (req.body ?? {}) as { actions?: CalendarActionProposal[] };
      if (Array.isArray(actions) && actions.length > MAX_CALENDAR_ACTIONS) {
        res.status(400).json({ error: 'عدد التعديلات أكبر من المسموح في طلب واحد.' });
        return;
      }
      if (!Array.isArray(actions) || actions.length === 0) {
        res.status(400).json({ error: 'لا توجد تعديلات لتنفيذها.' });
        return;
      }

      const timeZone = safeTimeZone(req.get(TIME_ZONE_HEADER));
      const cal = getGoogleCalendarClient(authHeader);
      const results: Array<{
        title: string;
        operation: string;
        status: string;
        id?: string;
        htmlLink?: string;
        start?: string;
        end?: string;
      }> = [];

      const isLikelyGoogleEventId = (id?: string) =>
        Boolean(id && !id.includes('prayer_') && !id.startsWith('chat-') && id.length >= 6);

      for (const act of actions) {
        const op = act.operation;
        const calendarId = act.calendarId || 'primary';
        const { startDateTime, endDateTime } = computeEventRange(
          timeZone,
          act.dateIso,
          act.startTime24,
          act.durationMinutes
        );

        let targetEventId = isLikelyGoogleEventId(act.eventId) ? act.eventId : undefined;
        if (act.applyToAllDays && targetEventId && targetEventId.includes('_')) {
          targetEventId = targetEventId.split('_')[0];
        }

        if ((op === 'delete' || op === 'update' || op === 'shift') && !targetEventId && act.title) {
          const searchRes = await cal.events.list({
            calendarId,
            q: act.title.replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim() || act.title,
            singleEvents: true,
            maxResults: 50,
            timeZone,
            timeMin: new Date(Date.now() - 24 * 60 * 60_000).toISOString(),
            timeMax: new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString(),
          });
          const match = findExactEventMatch(searchRes.data.items, act.title, act.dateIso ?? '');
          if (match?.id) {
            targetEventId = (act.applyToAllDays && match.recurringEventId)
              ? match.recurringEventId
              : (act.applyToAllDays && match.id.includes('_'))
                ? match.id.split('_')[0]
                : match.id;
          }
        }

        if (op === 'delete') {
          if (targetEventId) {
            try {
              await cal.events.delete({
                calendarId,
                eventId: targetEventId,
              });
            } catch (delErr: unknown) {
              const code =
                typeof delErr === 'object' && delErr !== null && 'code' in delErr
                  ? Number((delErr as { code?: unknown }).code)
                  : 0;
              if (code !== 410 && code !== 404) throw delErr;
            }
            results.push({
              title: act.title,
              operation: op,
              status: 'deleted',
              id: targetEventId,
            });
          } else {
            results.push({
              title: act.title,
              operation: op,
              status: 'deleted_in_app_only',
            });
          }
        } else if ((op === 'update' || op === 'shift') && targetEventId) {
          // As on the direct path: without both, a rename would move the event to today at 09:00.
          const moved = Boolean(act.dateIso && act.startTime24);
          const patchRes = await cal.events.patch({
            calendarId,
            eventId: targetEventId,
            requestBody: {
              summary: act.title,
              description: act.description,
              ...(moved && {
                start: { dateTime: startDateTime, timeZone },
                end: { dateTime: endDateTime, timeZone },
              }),
            },
          });
          results.push({
            title: act.title,
            operation: op,
            status: 'updated',
            id: patchRes.data.id ?? targetEventId,
            htmlLink: patchRes.data.htmlLink ?? undefined,
            ...(moved && { start: startDateTime, end: endDateTime }),
          });
        } else if (op === 'update' || op === 'shift') {
          // A failed update must never create a second event.
          results.push({ title: act.title, operation: op, status: 'not_found' });
        } else {
          const validByDays = Array.isArray(act.byDays)
            ? act.byDays.filter((d) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].includes(d))
            : [];
          const recurrence =
            act.recurrenceRule === 'DAILY'
              ? ['RRULE:FREQ=DAILY']
              : act.recurrenceRule === 'WEEKLY'
                ? [
                    validByDays.length > 0
                      ? `RRULE:FREQ=WEEKLY;BYDAY=${validByDays.join(',')}`
                      : 'RRULE:FREQ=WEEKLY',
                  ]
                : undefined;

          const insertRes = await cal.events.insert({
            calendarId,
            requestBody: {
              summary: act.title,
              description:
                act.description ?? 'تم الإنشاء والمزامنة عبر شات Gemini · إيقاع اليوم DayRhythm',
              start: { dateTime: startDateTime, timeZone },
              end: { dateTime: endDateTime, timeZone },
              recurrence,
            },
          });
          results.push({
            title: act.title,
            operation: 'create',
            status: 'created',
            id: insertRes.data.id ?? undefined,
            htmlLink: insertRes.data.htmlLink ?? undefined,
            start: startDateTime,
            end: endDateTime,
          });
        }
      }

      const opId = emitUserSync(
        req,
        res,
        'calendar',
        actions[0]?.operation ?? 'mutate',
        'cal'
      );

      res.json({ ok: true, opId, results });
    } catch (err: unknown) {
      const status = extractGoogleApiErrorStatus(err);
      console.error('[calendar] write failed:', err);
      res.status(status).json({ error: 'تعذر تنفيذ تعديلات Google Calendar.' });
    }
  });
}

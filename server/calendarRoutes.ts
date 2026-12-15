import type { Express } from 'express';
import {
  getGoogleCalendarClient,
  computeCairoEventRange,
  type CalendarActionProposal,
} from './config';
import { requireFirebaseIdTokenHeader } from './security';
import { registerTasksRoutes } from './routes/tasksRoutes';
import {
  emitUserSync,
  extractGoogleApiErrorStatus,
  requireBearerAuthHeader,
} from './routes/workspaceShared';

// Google Calendar + Google Tasks HTTP mutations. Gemini proposes, the user confirms, these execute.
export function registerCalendarRoutes(app: Express): void {
  app.get('/api/calendar/events', requireFirebaseIdTokenHeader, async (req, res) => {
    try {
      const authHeader = requireBearerAuthHeader(
        req,
        res,
        'يرجى تسجيل الدخول بحساب جوجل لعرض أحداث التقويم.'
      );
      if (!authHeader) return;

      const now = new Date();
      const startRange = new Date(now.getTime() - 24 * 60 * 60_000);
      const endRange = new Date(now.getTime() + 14 * 24 * 60 * 60_000);

      const cal = getGoogleCalendarClient(authHeader);

      let calendars: Array<{
        id: string;
        summary: string;
        backgroundColor?: string;
        primary?: boolean;
      }> = [];

      try {
        const calListRes = await cal.calendarList.list({
          minAccessRole: 'reader',
          showHidden: false,
        });
        calendars = (calListRes.data.items ?? [])
          .filter((c) => Boolean(c.id))
          .slice(0, 8)
          .map((c) => ({
            id: String(c.id),
            summary: String(c.summaryOverride ?? c.summary ?? 'التقويم'),
            backgroundColor: c.backgroundColor ? String(c.backgroundColor) : undefined,
            primary: Boolean(c.primary),
          }));
      } catch {
        // Fallback smoothly if user granted events scope before calendarList scope
        calendars = [];
      }

      if (calendars.length === 0) {
        calendars = [{ id: 'primary', summary: 'التقويم الأساسي', primary: true }];
      }

      const fetchedLists = await Promise.allSettled(
        calendars.map(async (cInfo) => {
          const response = await cal.events.list({
            calendarId: cInfo.id,
            singleEvents: true,
            orderBy: 'startTime',
            timeMin: startRange.toISOString(),
            timeMax: endRange.toISOString(),
            maxResults: 120,
          });
          const items = response.data.items ?? [];
          return items.map((ev) => ({
            id: String(ev.id ?? ''),
            calendarId: cInfo.id,
            calendarTitle: cInfo.summary,
            calendarColor: cInfo.backgroundColor,
            summary: String(ev.summary ?? '(بدون عنوان)'),
            start: String(ev.start?.dateTime ?? ev.start?.date ?? ''),
            end: String(ev.end?.dateTime ?? ev.end?.date ?? ''),
            isAllDay: Boolean(ev.start?.date && !ev.start?.dateTime),
            description: String(ev.description ?? ''),
            location: ev.location ? String(ev.location) : undefined,
            htmlLink: ev.htmlLink ? String(ev.htmlLink) : undefined,
            status: ev.status ? String(ev.status) : undefined,
            isRecurring: Boolean(ev.recurringEventId),
            recurringEventId: ev.recurringEventId ? String(ev.recurringEventId) : undefined,
          }));
        })
      );

      const merged: Array<{
        id: string;
        calendarId: string;
        calendarTitle: string;
        calendarColor?: string;
        summary: string;
        start: string;
        end: string;
        isAllDay: boolean;
        description: string;
        location?: string;
        htmlLink?: string;
        status?: string;
        isRecurring?: boolean;
        recurringEventId?: string;
      }> = [];
      const seenKeys = new Set<string>();

      for (const result of fetchedLists) {
        if (result.status !== 'fulfilled') continue;
        for (const ev of result.value) {
          const key = `${ev.calendarId}:${ev.id}`;
          if (!ev.id || seenKeys.has(key)) continue;
          seenKeys.add(key);
          merged.push(ev);
        }
      }

      merged.sort((a, b) => a.start.localeCompare(b.start));

      res.json({ calendars, events: merged });
    } catch (err: unknown) {
      const status = extractGoogleApiErrorStatus(err);
      const msg = err instanceof Error ? err.message : 'خطأ في قراءة Google Calendar.';
      res.status(status).json({ error: msg });
    }
  });

  // 2. Execute user-confirmed Google Calendar mutations via @googleapis/calendar
  app.post('/api/calendar/execute', requireFirebaseIdTokenHeader, async (req, res) => {
    try {
      const authHeader = requireBearerAuthHeader(
        req,
        res,
        'يرجى تسجيل الدخول بحساب جوجل لتنفيذ التعديلات على التقويم.'
      );
      if (!authHeader) return;

      const { actions } = (req.body ?? {}) as { actions?: CalendarActionProposal[] };
      if (!Array.isArray(actions) || actions.length === 0) {
        res.status(400).json({ error: 'لا توجد تعديلات لتنفيذها.' });
        return;
      }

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
        const { startDateTime, endDateTime } = computeCairoEventRange(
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
            maxResults: 5,
            timeMin: new Date(Date.now() - 24 * 60 * 60_000).toISOString(),
            timeMax: new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString(),
          });
          const match = searchRes.data.items?.find((item) => item.id);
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
          const patchRes = await cal.events.patch({
            calendarId,
            eventId: targetEventId,
            requestBody: {
              summary: act.title,
              description: act.description,
              start: { dateTime: startDateTime, timeZone: 'Africa/Cairo' },
              end: { dateTime: endDateTime, timeZone: 'Africa/Cairo' },
            },
          });
          results.push({
            title: act.title,
            operation: op,
            status: 'updated',
            id: patchRes.data.id ?? targetEventId,
            htmlLink: patchRes.data.htmlLink ?? undefined,
            start: startDateTime,
            end: endDateTime,
          });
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
              start: { dateTime: startDateTime, timeZone: 'Africa/Cairo' },
              end: { dateTime: endDateTime, timeZone: 'Africa/Cairo' },
              recurrence,
            },
          });
          results.push({
            title: act.title,
            operation: op === 'update' || op === 'shift' ? op : 'create',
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
      const msg = err instanceof Error ? err.message : 'تعذر تنفيذ تعديلات Google Calendar.';
      res.status(status).json({ error: msg });
    }
  });

  registerTasksRoutes(app);
}

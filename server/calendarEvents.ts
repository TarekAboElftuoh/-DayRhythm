import { getGoogleCalendarClient } from './config';

export type CalendarListEntry = {
  id: string;
  summary: string;
  backgroundColor?: string;
  primary?: boolean;
};

export type MergedCalendarEvent = {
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
};

// Reads up to 8 calendars (-1d..+14d) and merges de-duplicated events sorted by start.
export async function fetchMergedCalendarEvents(
  authHeader: string
): Promise<{ calendars: CalendarListEntry[]; events: MergedCalendarEvent[] }> {
  const now = new Date();
  const startRange = new Date(now.getTime() - 24 * 60 * 60_000);
  const endRange = new Date(now.getTime() + 14 * 24 * 60 * 60_000);

  const cal = getGoogleCalendarClient(authHeader);

  let calendars: CalendarListEntry[] = [];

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
    calendars.map(async (cInfo): Promise<MergedCalendarEvent[]> => {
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

  const events: MergedCalendarEvent[] = [];
  const seenKeys = new Set<string>();

  for (const result of fetchedLists) {
    if (result.status !== 'fulfilled') continue;
    for (const ev of result.value) {
      const key = `${ev.calendarId}:${ev.id}`;
      if (!ev.id || seenKeys.has(key)) continue;
      seenKeys.add(key);
      events.push(ev);
    }
  }

  events.sort((a, b) => a.start.localeCompare(b.start));
  return { calendars, events };
}

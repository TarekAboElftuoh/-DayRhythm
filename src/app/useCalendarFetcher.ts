import { useCallback } from 'react';
import type React from 'react';
import type { GoogleCalendarEventItem, GoogleCalendarInfo } from '../types/dayrhythm';
import { getCalendarAccessToken, getOrRefreshCalendarAccessToken } from '../services/googleCalendarAuth';
import { hasSameOriginBackend } from '../services/api/transport';
import { getFirebaseIdToken } from '../services/firebaseIdToken';
import { overlayQueuedCalendar } from './applyQueuedCalendarActions';
import { ACTIVE_UID_STORAGE_KEY, loadOfflineWorkspaceCache, OFFLINE_CAL_PREFIX, saveOfflineWorkspaceCache } from '../utils/appHelpers/storage';

export interface UseCalendarFetcherParams {
  activeTimeZone: string;
  recentlyCreatedEventIdsRef: React.MutableRefObject<Set<string>>;
  setLoadingEvents: React.Dispatch<React.SetStateAction<boolean>>;
  onWorkspaceOnline: (syncedAtIso?: string) => void;
  setCalendarList: React.Dispatch<React.SetStateAction<GoogleCalendarInfo[]>>;
  setCalendarEvents: React.Dispatch<React.SetStateAction<GoogleCalendarEventItem[]>>;
  handleWorkspaceUnauthorized: () => void;
}

export function useCalendarFetcher({
  activeTimeZone,
  recentlyCreatedEventIdsRef,
  setLoadingEvents,
  onWorkspaceOnline,
  setCalendarList,
  setCalendarEvents,
  handleWorkspaceUnauthorized,
}: UseCalendarFetcherParams) {
  return useCallback(async (tokenOverride?: string) => {
    let token: string | null = tokenOverride ?? getCalendarAccessToken();
    if (!token) {
      try {
        token = (await getOrRefreshCalendarAccessToken()) || null;
      } catch {
        // ignore
      }
    }
    if (!token) return;
    setLoadingEvents(true);

    // A failed token lookup must not throw past this point, or the loading flag never clears.
    let firebaseIdToken: string | null = null;
    try {
      firebaseIdToken = hasSameOriginBackend() ? await getFirebaseIdToken() : null;
    } catch {
      firebaseIdToken = null;
    }
    if (firebaseIdToken) {
      try {
        const res = await fetch('/api/calendar/events', {
          headers: { Authorization: `Bearer ${token}`, 'X-Firebase-Id-Token': firebaseIdToken },
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.status === 401 && contentType.includes('application/json')) {
          handleWorkspaceUnauthorized();
          setLoadingEvents(false);
          return;
        }
        if (res.ok && contentType.includes('application/json')) {
          setLoadingEvents(false);
          const syncedAtIso = new Date().toISOString();
          onWorkspaceOnline(syncedAtIso);
          const data = await res.json();
          const nextCals = Array.isArray(data.calendars) ? data.calendars : undefined;
          const nextEvs = Array.isArray(data.events) ? data.events : undefined;
          if (nextCals) setCalendarList(nextCals);
          if (nextEvs) {
            setCalendarEvents((prev) => {
              const missingNew = prev.filter(
                (e) =>
                  !nextEvs.some((fresh: GoogleCalendarEventItem) => fresh.id === e.id) &&
                  recentlyCreatedEventIdsRef.current.has(e.id)
              );
              return overlayQueuedCalendar([...nextEvs, ...missingNew].sort((a, b) => a.start.localeCompare(b.start)), activeTimeZone);
            });
          }
          const activeUid = localStorage.getItem(ACTIVE_UID_STORAGE_KEY);
          if (nextCals || nextEvs) {
            saveOfflineWorkspaceCache(OFFLINE_CAL_PREFIX, activeUid, {
              calendars: nextCals ?? [],
              events: nextEvs ?? [],
              syncedAtIso,
            });
          }
          return;
        }
      } catch {
        // Standalone APK/EXE without Express proxy: fall through to direct Google API
      }
    }

    try {
      const calRes = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (calRes.status === 401) {
        handleWorkspaceUnauthorized();
        return;
      }
      if (!calRes.ok) return;
      const syncedAtIso = new Date().toISOString();
      onWorkspaceOnline(syncedAtIso);
      const calJson = (await calRes.json()) as { items?: Array<Record<string, unknown>> };
      const rawCals = Array.isArray(calJson.items) ? calJson.items : [];
      const mappedCals: GoogleCalendarInfo[] = rawCals.map((c) => ({
        id: String(c.id || 'primary'),
        summary: String(c.summary || 'التقويم الرئيسي'),
        primary: Boolean(c.primary),
        backgroundColor: typeof c.backgroundColor === 'string' ? c.backgroundColor : undefined,
      }));
      setCalendarList(mappedCals);

      const now = new Date();
      const timeMin = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString();
      const timeMax = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14).toISOString();
      const targetCals = [...mappedCals]
        .sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)))
        .slice(0, 6);
      const allEvents: GoogleCalendarEventItem[] = [];
      // One calendar that Google refuses must not hide new events in the others.
      const failed = new Set<string>();
      let hitUnauthorized = false;

      await Promise.all(
        targetCals.map(async (cal) => {
          try {
            const baseUrl =
              `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.id)}/events` +
              `?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`;
            const items: Array<Record<string, unknown>> = [];
            let pageToken = '';
            for (let page = 0; page < 6; page += 1) {
              const evRes = await fetch(
                pageToken ? `${baseUrl}&pageToken=${encodeURIComponent(pageToken)}` : baseUrl,
                { headers: { Authorization: `Bearer ${token}` } }
              );
              if (evRes.status === 401) {
                hitUnauthorized = true;
                break;
              }
              if (!evRes.ok) {
                failed.add(cal.id);
                return;
              }
              const evJson = (await evRes.json()) as {
                items?: Array<Record<string, unknown>>;
                nextPageToken?: string;
              };
              items.push(...(evJson.items || []));
              pageToken = evJson.nextPageToken || '';
              if (!pageToken) break;
            }
            for (const ev of items) {
              const startObj = (ev.start || {}) as { dateTime?: string; date?: string };
              const endObj = (ev.end || {}) as { dateTime?: string; date?: string };
              const startVal = startObj.dateTime || startObj.date || '';
              const endVal = endObj.dateTime || endObj.date || startVal;
              if (!startVal) continue;
              allEvents.push({
                id: String(ev.id || `${cal.id}-${startVal}`),
                calendarId: cal.id,
                calendarTitle: cal.summary,
                calendarColor: cal.backgroundColor,
                summary: String(ev.summary || '(بدون عنوان)'),
                description: typeof ev.description === 'string' ? ev.description : '',
                location: typeof ev.location === 'string' ? ev.location : undefined,
                start: startVal,
                end: endVal,
                isAllDay: Boolean(startObj.date && !startObj.dateTime),
                htmlLink: typeof ev.htmlLink === 'string' ? ev.htmlLink : undefined,
                status: typeof ev.status === 'string' ? ev.status : undefined,
                isRecurring: Boolean(ev.recurringEventId),
                recurringEventId:
                  typeof ev.recurringEventId === 'string' ? ev.recurringEventId : undefined,
              });
            }
          } catch {
            failed.add(cal.id);
          }
        })
      );

      if (hitUnauthorized) {
        handleWorkspaceUnauthorized();
        return;
      }
      if (targetCals.length > 0 && failed.size === targetCals.length) return;
      if (targetCals.some((cal) => cal.primary && failed.has(cal.id))) failed.add('primary');
      const withFailed = (known: GoogleCalendarEventItem[]) => [
        ...allEvents,
        ...known.filter((e) => failed.has(e.calendarId ?? 'primary') && !allEvents.some((fresh) => fresh.id === e.id)),
      ].sort((a, b) => a.start.localeCompare(b.start));
      setCalendarEvents((prev) => {
        const known = withFailed(prev);
        const missingNew = prev.filter(
          (e) =>
            !known.some((fresh) => fresh.id === e.id) &&
            recentlyCreatedEventIdsRef.current.has(e.id)
        );
        return overlayQueuedCalendar([...known, ...missingNew].sort((a, b) => a.start.localeCompare(b.start)), activeTimeZone);
      });
      const activeUid = localStorage.getItem(ACTIVE_UID_STORAGE_KEY);
      saveOfflineWorkspaceCache(OFFLINE_CAL_PREFIX, activeUid, {
        calendars: mappedCals,
        events: withFailed(failed.size > 0
          ? loadOfflineWorkspaceCache<{ events?: GoogleCalendarEventItem[] }>(OFFLINE_CAL_PREFIX, activeUid)?.events ?? [] : []),
        syncedAtIso,
      });
    } catch {
      // ignore offline errors
    } finally {
      setLoadingEvents(false);
    }
  }, [
    activeTimeZone,
    handleWorkspaceUnauthorized,
    recentlyCreatedEventIdsRef,
    setCalendarEvents,
    setCalendarList,
    setLoadingEvents,
    onWorkspaceOnline,
  ]);
}

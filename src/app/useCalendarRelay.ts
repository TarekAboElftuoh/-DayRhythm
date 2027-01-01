import { useEffect } from 'react';
import type React from 'react';
import type { CalendarActionProposal, GoogleCalendarEventItem } from '../types/dayrhythm';
import { canRenewSilently } from '../services/nativeGoogleToken';
import { SPIRC_READY_EVENT } from '../services/spirc/entityBus';
import { readGoogleOfflineQueue } from '../utils/appHelpers/googleActions';
import { ACTIVE_UID_STORAGE_KEY, loadOfflineWorkspaceCache, OFFLINE_CAL_PREFIX, saveOfflineWorkspaceCache } from '../utils/appHelpers/storage';
import { overlayCalendarActions, overlayQueuedCalendar } from './applyQueuedCalendarActions';
import { CALENDAR_RELAY_EVENT, sendFinishedRelays } from './calendarRelay';

interface UseCalendarRelayParams {
  activeTimeZone: string;
  setCalendarEvents: React.Dispatch<React.SetStateAction<GoogleCalendarEventItem[]>>;
  setQueuedGoogleOpsCount: React.Dispatch<React.SetStateAction<number>>;
  flushQueue: (options?: { force?: boolean; retryNow?: boolean }) => Promise<unknown>;
}

/** The phone wrote these. This device cannot re-read Google, so its saved copy must keep them after a restart. */
function keepInSavedCopy(done: CalendarActionProposal[], timeZone: string): void {
  if (done.length === 0 || canRenewSilently()) return;
  const uid = localStorage.getItem(ACTIVE_UID_STORAGE_KEY);
  const saved = loadOfflineWorkspaceCache<{ events?: GoogleCalendarEventItem[] }>(OFFLINE_CAL_PREFIX, uid);
  const events = overlayCalendarActions(Array.isArray(saved?.events) ? saved.events : [], done, timeZone);
  saveOfflineWorkspaceCache(OFFLINE_CAL_PREFIX, uid, { ...saved, events });
}

/** Shows calendar edits arriving from another device at once, then writes them to Google. */
export function useCalendarRelay({ activeTimeZone, setCalendarEvents, setQueuedGoogleOpsCount, flushQueue }: UseCalendarRelayParams): void {
  useEffect(() => {
    const onRelay = (ev: Event) => {
      const done = (ev as CustomEvent<CalendarActionProposal[]>).detail;
      keepInSavedCopy(done, activeTimeZone);
      setQueuedGoogleOpsCount(readGoogleOfflineQueue().length);
      if (done.length > 0) return;
      setCalendarEvents((prev) => overlayQueuedCalendar(prev, activeTimeZone));
      void flushQueue({ force: true, retryNow: true });
    };
    const onReady = () => {
      sendFinishedRelays();
      void flushQueue({ force: true });
    };
    window.addEventListener(CALENDAR_RELAY_EVENT, onRelay);
    window.addEventListener(SPIRC_READY_EVENT, onReady);
    return () => {
      window.removeEventListener(CALENDAR_RELAY_EVENT, onRelay);
      window.removeEventListener(SPIRC_READY_EVENT, onReady);
    };
  }, [activeTimeZone, setCalendarEvents, setQueuedGoogleOpsCount, flushQueue]);
}

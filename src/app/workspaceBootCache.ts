import type { GmailDigestItem, GoogleCalendarEventItem, GoogleCalendarInfo } from '../types/dayrhythm';
import { readAuthHint } from '../services/authHint';
import { loadOfflineWorkspaceCache, OFFLINE_CAL_PREFIX, OFFLINE_GMAIL_PREFIX } from '../utils/appHelpers/storage';

interface BootWorkspace {
  calendars: GoogleCalendarInfo[];
  events: GoogleCalendarEventItem[];
  digest: GmailDigestItem[];
  scanned: number;
}

let memo: BootWorkspace | null = null;

/** Frame-1 Calendar/Gmail data for the remembered user (empty when there is no hint or no cache). */
function bootWorkspace(): BootWorkspace {
  if (memo) return memo;
  const uid = readAuthHint()?.uid;
  const cal = loadOfflineWorkspaceCache<{ calendars?: GoogleCalendarInfo[]; events?: GoogleCalendarEventItem[] }>(OFFLINE_CAL_PREFIX, uid);
  const gm = loadOfflineWorkspaceCache<{ digestItems?: GmailDigestItem[]; scannedCount?: number }>(OFFLINE_GMAIL_PREFIX, uid);
  memo = {
    calendars: Array.isArray(cal?.calendars) ? cal.calendars : [],
    events: Array.isArray(cal?.events) ? cal.events : [],
    digest: Array.isArray(gm?.digestItems) ? gm.digestItems : [],
    scanned: typeof gm?.scannedCount === 'number' ? gm.scannedCount : 0,
  };
  return memo;
}

export const bootCalendarList = () => bootWorkspace().calendars;
export const bootCalendarEvents = () => bootWorkspace().events;
export const bootGmailDigest = () => bootWorkspace().digest;
export const bootGmailScanned = () => bootWorkspace().scanned;
export function resetBootWorkspaceMemo(): void {
  memo = null;
}

/** Scenario stand-ins for the Firebase app, Google sign-in and the Drive file: the network edges next to Firestore. */
import type { User } from 'firebase/auth';
import type { DriveReadResult, FullDayRhythmCloudBackup } from '../../services/googleDriveStorage';

type AuthListener = (user: User | null) => void;
const authListeners = new Set<AuthListener>();
/** The real `firebase/auth` functions call these methods. A saved sign-in is reported right after subscribing. */
function subscribe(listener: AuthListener): () => void {
  authListeners.add(listener);
  queueMicrotask(() => { if (auth.currentUser && authListeners.has(listener)) listener(auth.currentUser); });
  return () => { authListeners.delete(listener); };
}
const auth = {
  currentUser: null as User | null, useDeviceLanguage: () => {}, onAuthStateChanged: subscribe, onIdTokenChanged: subscribe,
};

export const account = {
  /** Google access token; null means Drive and Calendar are not linked. */
  token: null as string | null,
  driveFile: null as FullDayRhythmCloudBackup | null,
  driveSaves: [] as FullDayRhythmCloudBackup[],
  reset(): void {
    authListeners.clear();
    auth.currentUser = null;
    account.token = null;
    account.driveFile = null;
    account.driveSaves.length = 0;
  },
  /** Firebase reports a sign-in, a switch or (null) a sign-out. */
  signIn(uid: string | null): void {
    auth.currentUser = uid ? { uid, isAnonymous: false, getIdToken: async () => `id-${uid}` } as unknown as User : null;
    authListeners.forEach((listener) => listener(auth.currentUser));
  },
};

export const firebaseCore = {
  auth, app: {}, db: {}, firebaseConfig: {}, configuredDbId: 'test', getNativeCloudAuthPayload: () => null,
};
export const calendarAuth = {
  /** Reports a linked Google account, which is what makes the app read Drive. */
  initCalendarAuth: (onLinked?: (user: User, token: string) => void) =>
    subscribe((user) => { if (user && account.token) onLinked?.(user, account.token); }),
  getOrRefreshCalendarAccessToken: async () => account.token,
  refreshGoogleCalendarTokenSilently: async () => account.token,
  getCalendarAccessToken: () => account.token,
  signOutGoogleCalendar: async () => account.signIn(null),
};
export const driveStorage = {
  loadFromGoogleDriveAppData: async (): Promise<DriveReadResult> =>
    account.driveFile ? { status: 'ok', data: account.driveFile } : { status: 'not_found' },
  saveToGoogleDriveAppData: async (_token: string, backup: FullDayRhythmCloudBackup): Promise<boolean> => {
    account.driveFile = JSON.parse(JSON.stringify(backup)) as FullDayRhythmCloudBackup;
    account.driveSaves.push(account.driveFile);
    return true;
  },
};

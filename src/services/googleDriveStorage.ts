import { refreshGoogleCalendarTokenSilently } from './googleCalendarAuth';
import {
  GDRIVE_BACKUP_FILENAME,
  getDriveApiStatus,
  setDriveApiStatus,
  getStoredFileId,
  storeFileId,
  type FullDayRhythmCloudBackup,
  type DriveApiStatus,
} from './googleDriveTypes';

export {
  GDRIVE_BACKUP_FILENAME,
  getDriveApiStatus,
  type FullDayRhythmCloudBackup,
  type DriveApiStatus,
};

export type DriveReadResult =
  | { status: 'ok'; data: FullDayRhythmCloudBackup }
  | { status: 'not_found' }
  | { status: 'error'; reason: string };

const FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const REQUEST_TIMEOUT_MS = 60_000;
const MAX_BACKUP_COPIES = 3;
const BACKUP_PREFIX = GDRIVE_BACKUP_FILENAME.replace(/\.json$/, '');

interface BackupCopy { id: string; name: string; modifiedTime: string }

/** One copy per day: a save happens after almost every tap, so one per save would push out the good copies in minutes. */
const copyNameFor = (now: Date): string => `${BACKUP_PREFIX}_${now.toISOString().slice(0, 10)}.json`;

// One refresh budget per backup, shared by lookup, creation and transfer.
// Re-entering the entire save on every 401 would reserialize the payload indefinitely.
function driveClient(token: string, isAllowed?: () => boolean) {
  let refreshed = false;
  return async (url: string, method = 'GET', body?: string, contentType = 'application/json') => {
    const send = () => fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': contentType }),
      },
      body,
      // Saves run one after another: a request that never ends would block every later backup.
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const response = await send();
    if (response.status !== 401 || refreshed) return response;
    refreshed = true;
    const fresh = await refreshGoogleCalendarTokenSilently();
    if (!fresh || fresh === token || (isAllowed && !isAllowed())) return response;
    token = fresh;
    return send();
  };
}

type DriveRequest = ReturnType<typeof driveClient>;

async function reportForbidden(response: Response): Promise<void> {
  const errJson = await response.json().catch(() => ({}));
  const str = JSON.stringify(errJson);
  const isServiceDisabled = str.includes('SERVICE_DISABLED') || str.includes('has not been used in project');
  setDriveApiStatus({
    status: isServiceDisabled ? 'service_disabled' : 'scope_missing',
    enableUrl: 'https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=527201435015',
  });
  console.warn('[GoogleDriveStorage] Google Drive API 403:', getDriveApiStatus().status, errJson);
}

type CopyList = { ok: true; copies: BackupCopy[] } | { ok: false; reason: string };

/** Every backup copy, newest first, including the single undated file older versions wrote. */
async function listBackupCopies(request: DriveRequest): Promise<CopyList> {
  // For names, `contains` matches a prefix.
  const query = encodeURIComponent(`name contains '${BACKUP_PREFIX}' and trashed = false`);
  const res = await request(
    `${FILES_URL}?spaces=appDataFolder&q=${query}&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime)&pageSize=100`
  );
  if (res.status === 403) await reportForbidden(res);
  if (!res.ok) return { ok: false, reason: `http_${res.status}` };
  const data: { files?: Array<Partial<BackupCopy>> } = await res.json();
  const copies = (data.files ?? []).flatMap((f) =>
    f.id ? [{ id: f.id, name: f.name ?? '', modifiedTime: f.modifiedTime ?? '' }] : []);
  return { ok: true, copies: copies.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime)) };
}

function parseBackup(raw: string): FullDayRhythmCloudBackup | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as FullDayRhythmCloudBackup : null;
  } catch {
    return null;
  }
}

let writeGeneration = 0;

/** Cancels any queued or pre-write Drive upload so a failed read cannot be followed by an overwrite. */
export function cancelPendingDriveUploads(): void {
  writeGeneration += 1;
}

/** Reads the newest usable copy. `not_found` means Drive answered and holds no backup; every failure is `error`. */
export async function loadFromGoogleDriveAppData(token: string): Promise<DriveReadResult> {
  const fail = (reason: string): DriveReadResult => {
    cancelPendingDriveUploads();
    return { status: 'error', reason };
  };
  if (!token) return fail('no_token');
  try {
    const request = driveClient(token);
    const list = await listBackupCopies(request);
    if (!list.ok) return fail(list.reason);

    let damaged = false;
    for (const copy of list.copies) {
      const res = await request(`${FILES_URL}/${encodeURIComponent(copy.id)}?alt=media`);
      if (res.status === 404) continue;
      if (res.status === 403) await reportForbidden(res);
      if (!res.ok) {
        console.warn('[GoogleDriveStorage] Failed to download backup media:', res.status);
        return fail(`http_${res.status}`);
      }
      const raw = await res.text();
      if (!raw.trim()) continue; // created by an older version whose upload never finished
      const data = parseBackup(raw);
      if (data) return { status: 'ok', data };
      damaged = true;
    }
    return damaged ? fail('invalid_json') : { status: 'not_found' };
  } catch (err) {
    console.warn('[GoogleDriveStorage] Error loading cloud account backup:', err);
    return fail(err instanceof Error ? err.name : 'network');
  }
}

/** Creates the file with its content in one request, so a failed upload never leaves an empty copy. */
function createCopy(request: DriveRequest, name: string, content: string): Promise<Response> {
  const boundary = `dayrhythm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  const metadata = JSON.stringify({ name, parents: ['appDataFolder'], description: 'DayRhythm account backup' });
  const part = (body: string) => `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n`;
  return request(`${UPLOAD_URL}?uploadType=multipart&fields=id`, 'POST',
    `${part(metadata)}${part(content)}--${boundary}--`, `multipart/related; boundary=${boundary}`);
}

async function uploadBackup(token: string, backup: FullDayRhythmCloudBackup, isAllowed: () => boolean): Promise<boolean> {
  if (!isAllowed()) return false;
  try {
    const request = driveClient(token, isAllowed);
    const list = await listBackupCopies(request);
    if (!list.ok || !isAllowed()) return false;

    const name = copyNameFor(new Date());
    const content = JSON.stringify(backup, null, 2);
    // A file created seconds ago may not be listed yet: remember it instead of creating a twin.
    const [storedName, storedId] = (getStoredFileId() ?? '').split(':');
    const todayId = list.copies.find((copy) => copy.name === name)?.id ?? (storedName === name ? storedId : undefined);
    let res = todayId
      ? await request(`${UPLOAD_URL}/${encodeURIComponent(todayId)}?uploadType=media`, 'PATCH', content)
      : await createCopy(request, name, content);
    if (todayId && res.status === 404) {
      if (!isAllowed()) return false;
      res = await createCopy(request, name, content);
    }
    if (res.status === 403) await reportForbidden(res);
    if (!res.ok) {
      console.warn('[GoogleDriveStorage] Failed to save backup copy:', res.status);
      return false;
    }
    const saved: { id?: string } = await res.json().catch(() => ({}));
    const savedId = saved.id ?? todayId;
    if (savedId) storeFileId(`${name}:${savedId}`);
    if (!isAllowed()) return true;

    // Only after today's copy is safe. A failed delete is retried by the next save.
    const older = list.copies.filter((copy) => copy.id !== savedId && copy.id !== todayId);
    for (const copy of older.slice(MAX_BACKUP_COPIES - 1)) {
      await request(`${FILES_URL}/${encodeURIComponent(copy.id)}`, 'DELETE').catch(() => undefined);
    }
    return true;
  } catch (err) {
    console.warn('[GoogleDriveStorage] Failed to save cloud account backup to Drive:', err);
    return false;
  }
}

let lastSave: Promise<unknown> = Promise.resolve();

/**
 * Saves the account state to today's copy in Drive's appDataFolder and keeps the newest three days.
 * Saves run one at a time: two at once would each create a file for today.
 */
export function saveToGoogleDriveAppData(
  token: string,
  backup: FullDayRhythmCloudBackup,
  canWrite?: () => boolean,
): Promise<boolean> {
  const gen = writeGeneration;
  const isAllowed = () => gen === writeGeneration && (!canWrite || canWrite());
  if (!token || !isAllowed()) return Promise.resolve(false);
  const save = lastSave.then(() => (isAllowed() ? uploadBackup(token, backup, isAllowed) : false));
  lastSave = save;
  return save;
}

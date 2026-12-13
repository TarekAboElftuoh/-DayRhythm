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

// One refresh budget per backup, shared by lookup, creation and transfer.
// Re-entering the entire save on every 401 would reserialize the payload indefinitely.
function driveClient(token: string) {
  let refreshed = false;
  return async (url: string, method = 'GET', body?: string) => {
    const send = () => fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body,
    });
    const response = await send();
    if (response.status !== 401 || refreshed) return response;
    refreshed = true;
    const fresh = await refreshGoogleCalendarTokenSilently();
    if (!fresh || fresh === token) return response;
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

async function getOrFindAppDataFileId(request: DriveRequest, create: boolean): Promise<string | null> {
  const knownId = getStoredFileId();
  if (knownId) return knownId;

  const query = encodeURIComponent(`name = '${GDRIVE_BACKUP_FILENAME}' and trashed = false`);
  const res = await request(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)&pageSize=5`
  );
  if (res.status === 403) await reportForbidden(res);
  if (!res.ok) return null;

  const data: { files?: Array<{ id?: string }> } = await res.json();
  const found = data.files?.[0]?.id;
  if (found) {
    storeFileId(found);
    return found;
  }

  if (!create) return null;
  const createRes = await request('https://www.googleapis.com/drive/v3/files', 'POST', JSON.stringify({
    name: GDRIVE_BACKUP_FILENAME,
    parents: ['appDataFolder'],
    description: 'DayRhythm Full Account Rhythm & Constitution Cloud Backup',
  }));
  if (!createRes.ok) {
    console.warn('[GoogleDriveStorage] Failed to create appDataFolder file:', createRes.status);
    return null;
  }

  const created: { id?: string } = await createRes.json();
  if (!created.id) return null;
  storeFileId(created.id);
  return created.id;
}

export async function loadFromGoogleDriveAppData(token: string): Promise<FullDayRhythmCloudBackup | null> {
  if (!token) return null;

  try {
    const request = driveClient(token);
    const fileId = await getOrFindAppDataFileId(request, false);
    if (!fileId) return null;

    const downloadRes = await request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
    );
    if (downloadRes.status === 404) {
      storeFileId(null);
      return null;
    }
    if (downloadRes.status === 401) return null;
    if (!downloadRes.ok) {
      console.warn('[GoogleDriveStorage] Failed to download backup media:', downloadRes.status);
      return null;
    }

    const rawText = await downloadRes.text();
    if (!rawText || !rawText.trim()) return null;

    const parsed: FullDayRhythmCloudBackup = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') return null;

    console.log(
      `[GoogleDriveStorage] Successfully hydrated cloud account backup from Google Drive (updated: ${parsed.updatedAtIso || 'unknown'})`
    );
    return parsed;
  } catch (err) {
    console.warn('[GoogleDriveStorage] Error loading cloud account backup:', err);
    return null;
  }
}

/**
 * Saves the entire application rhythm state to Google Drive appDataFolder.
 * 100% free, private to the user, encrypted in transit and at rest by Google.
 */
export async function saveToGoogleDriveAppData(
  token: string,
  backup: FullDayRhythmCloudBackup
): Promise<boolean> {
  if (!token) return false;

  try {
    const request = driveClient(token);
    let fileId = await getOrFindAppDataFileId(request, true);
    if (!fileId) return false;

    const payloadStr = JSON.stringify(backup, null, 2);
    const patch = (id: string) => request(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media`,
      'PATCH',
      payloadStr,
    );

    let patchRes = await patch(fileId);
    if (patchRes.status === 404) {
      storeFileId(null);
      fileId = await getOrFindAppDataFileId(request, true);
      if (!fileId) return false;
      patchRes = await patch(fileId);
    }
    if (patchRes.status === 401) return false;
    if (patchRes.status === 403) {
      await reportForbidden(patchRes);
      return false;
    }

    if (!patchRes.ok) {
      console.warn('[GoogleDriveStorage] Failed to patch appData file:', patchRes.status);
      return false;
    }

    return true;
  } catch (err) {
    console.warn('[GoogleDriveStorage] Failed to save cloud account backup to Drive:', err);
    return false;
  }
}

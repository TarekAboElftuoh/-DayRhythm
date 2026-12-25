import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { refreshGoogleCalendarTokenSilently } from './googleCalendarAuth';
import {
  cancelPendingDriveUploads,
  loadFromGoogleDriveAppData,
  saveToGoogleDriveAppData,
  type FullDayRhythmCloudBackup,
} from './googleDriveStorage';
import { storeFileId } from './googleDriveTypes';

vi.mock('./googleCalendarAuth', () => ({ refreshGoogleCalendarTokenSilently: vi.fn() }));

const backup: FullDayRhythmCloudBackup = {
  version: 1, updatedAtIso: '2026-12-13', updatedAtMs: 1, lifeProfile: DEFAULT_LIFE_PROFILE,
  medications: [], hydrationHistory: [], creativeActivities: [], memories: [],
};
const refresh = vi.mocked(refreshGoogleCalendarTokenSilently);

function mockDrive(...responses: Response[]) {
  const request = vi.fn<typeof fetch>().mockImplementation(async () => responses.shift() ?? new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', request);
  // Give even an unbounded retry chain a finite stopping point.
  refresh.mockResolvedValueOnce('second').mockResolvedValueOnce('third').mockResolvedValue(null);
  return request;
}

afterEach(() => {
  storeFileId(null);
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('Drive backup retry limit', () => {
  it.each([null, 'cached'])('stops after one refresh on persistent 401 during save with id %s', async (id) => {
    storeFileId(id);
    const request = mockDrive();
    expect(await saveToGoogleDriveAppData('first', backup)).toBe(false);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('uses one refresh across lookup and download', async () => {
    const request = mockDrive(new Response(null, { status: 401 }), Response.json({ files: [{ id: 'found' }] }));
    expect(await loadFromGoogleDriveAppData('first')).toEqual({ status: 'error', reason: 'http_401' });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('reuses the refreshed token after lookup and replaces a vanished copy once', async () => {
    const name = `dayrhythm_account_sync_${new Date().toISOString().slice(0, 10)}.json`;
    const request = mockDrive(
      new Response(null, { status: 401 }), Response.json({ files: [{ id: 'old', name }] }),
      new Response(null, { status: 404 }), Response.json({ id: 'new' }),
    );
    expect(await saveToGoogleDriveAppData('first', backup)).toBe(true);
    expect(request).toHaveBeenCalledTimes(4);
    for (const [, init] of request.mock.calls.slice(1)) {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer second');
    }
    expect(request.mock.calls.at(-1)?.[0]).toContain('uploadType=multipart');
  });
});

describe('Drive read result', () => {
  const files = (...ids: string[]) => Response.json({
    files: ids.map((id, i) => ({ id, name: 'dayrhythm_account_sync.json', modifiedTime: `2026-12-${20 - i}T00:00:00Z` })),
  });

  it('reports a missing backup only when Drive answered', async () => {
    mockDrive(Response.json({ files: [] }));
    expect(await loadFromGoogleDriveAppData('t')).toEqual({ status: 'not_found' });
  });

  it.each([500, 403, 429])('reports HTTP %s as an error at lookup and at download', async (status) => {
    mockDrive(new Response('{}', { status }));
    expect(await loadFromGoogleDriveAppData('t')).toEqual({ status: 'error', reason: `http_${status}` });
    mockDrive(files('a', 'b'), new Response('{}', { status }));
    expect(await loadFromGoogleDriveAppData('t')).toEqual({ status: 'error', reason: `http_${status}` });
  });

  it('reports a lost connection and unreadable JSON as errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect((await loadFromGoogleDriveAppData('t')).status).toBe('error');
    mockDrive(files('a'), new Response('{broken'));
    expect(await loadFromGoogleDriveAppData('t')).toEqual({ status: 'error', reason: 'invalid_json' });
  });

  it('falls back to the day before when the newest copy is damaged', async () => {
    mockDrive(files('a', 'b'), new Response('{broken'), Response.json(backup));
    expect(await loadFromGoogleDriveAppData('t')).toEqual({ status: 'ok', data: backup });
  });
});

describe('dated Drive copies', () => {
  /** A small in-memory Drive. */
  function fakeDrive(initial: Array<{ name: string; modifiedTime: string }> = []) {
    const files = initial.map((f, i) => ({ ...f, id: `seed${i}` }));
    let nextId = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      const modifiedTime = new Date().toISOString();
      const id = url.match(/files\/([^?]+)/)?.[1];
      if (init.method === 'GET') return Response.json({ files: [...files] });
      if (init.method === 'DELETE') {
        files.splice(files.findIndex((f) => f.id === id), 1);
        return new Response(null, { status: 204 });
      }
      if (init.method === 'PATCH') {
        const file = files.find((f) => f.id === id);
        if (!file) return new Response(null, { status: 404 });
        file.modifiedTime = modifiedTime;
        return Response.json({ id });
      }
      const name = /"name":"([^"]+)"/.exec(String(init.body))![1];
      files.push({ id: `new${nextId}`, name, modifiedTime });
      return Response.json({ id: `new${nextId++}` });
    }));
    return () => files.map((f) => f.name).sort();
  }
  const dated = (day: string) => `dayrhythm_account_sync_2026-12-${day}.json`;
  afterEach(() => { vi.useRealTimers(); });

  it('keeps one copy per day and only the newest three', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const names = fakeDrive([{ name: 'dayrhythm_account_sync.json', modifiedTime: '2026-12-01T00:00:00Z' }]);
    for (const day of ['10', '11', '12', '13']) {
      vi.setSystemTime(new Date(`2026-12-${day}T08:00:00Z`));
      expect(await saveToGoogleDriveAppData('t', backup)).toBe(true);
      expect(await saveToGoogleDriveAppData('t', backup)).toBe(true);
      if (day === '11') expect(names()).toEqual(['dayrhythm_account_sync.json', dated('10'), dated('11')].sort());
    }
    expect(names()).toEqual([dated('11'), dated('12'), dated('13')]);
  });

  it('creates one file when two first saves of the day overlap', async () => {
    const names = fakeDrive();
    await Promise.all([saveToGoogleDriveAppData('t', backup), saveToGoogleDriveAppData('t', backup)]);
    expect(names()).toHaveLength(1);
  });

  it('removes nothing when the upload fails', async () => {
    const request = mockDrive(
      Response.json({ files: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: `x${id}`, modifiedTime: id })) }),
      new Response(null, { status: 500 }),
    );
    expect(await saveToGoogleDriveAppData('t', backup)).toBe(false);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('aborts in-flight and queued uploads when a Drive read fails and closes the write gate', async () => {
    const todayName = `dayrhythm_account_sync_${new Date().toISOString().slice(0, 10)}.json`;
    let storedBody = JSON.stringify({ ...backup, updatedAtMs: 100 });
    const writes: string[] = [];
    let releaseList!: () => void;
    let markFirstStarted!: () => void;
    const listPaused = new Promise<void>((resolve) => { releaseList = resolve; });
    const firstStarted = new Promise<void>((resolve) => { markFirstStarted = resolve; });
    let listCalls = 0;

    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'PATCH' || method === 'POST') {
        writes.push(method);
        storedBody = String(init?.body ?? '');
        return Response.json({ id: 'today-1' });
      }
      if (url.includes('alt=media')) return new Response('{}', { status: 500 });
      listCalls += 1;
      if (listCalls === 1) {
        markFirstStarted();
        await listPaused;
      }
      return Response.json({ files: [{ id: 'today-1', name: todayName, modifiedTime: '2026-12-25T08:00:00Z' }] });
    }));

    let gateOpen = true;
    const canWrite = () => gateOpen;
    const first = saveToGoogleDriveAppData('t', { ...backup, updatedAtMs: 200 }, canWrite);
    const queued = saveToGoogleDriveAppData('t', { ...backup, updatedAtMs: 300 }, canWrite);
    await firstStarted;

    const read = await loadFromGoogleDriveAppData('t');
    expect(read).toEqual({ status: 'error', reason: 'http_500' });
    gateOpen = false;
    releaseList();

    expect(await Promise.all([first, queued])).toEqual([false, false]);
    expect(writes).toEqual([]);
    expect(JSON.parse(storedBody).updatedAtMs).toBe(100);
  });

  it('allows a new upload after cancelPendingDriveUploads once the gate re-opens', async () => {
    cancelPendingDriveUploads();
    const names = fakeDrive();
    expect(await saveToGoogleDriveAppData('t', backup, () => true)).toBe(true);
    expect(names()).toHaveLength(1);
  });
});

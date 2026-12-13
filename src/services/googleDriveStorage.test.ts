import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { refreshGoogleCalendarTokenSilently } from './googleCalendarAuth';
import { loadFromGoogleDriveAppData, saveToGoogleDriveAppData, type FullDayRhythmCloudBackup } from './googleDriveStorage';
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
    expect(await loadFromGoogleDriveAppData('first')).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('reuses the refreshed token after lookup and retries a stale file once', async () => {
    const request = mockDrive(
      new Response(null, { status: 401 }), Response.json({ files: [{ id: 'old' }] }),
      new Response(null, { status: 404 }), Response.json({ files: [] }), Response.json({ id: 'new' }), Response.json({}),
    );
    expect(await saveToGoogleDriveAppData('first', backup)).toBe(true);
    expect(request).toHaveBeenCalledTimes(6);
    for (const [, init] of request.mock.calls.slice(1)) {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer second');
    }
    expect(request.mock.calls.at(-1)?.[0]).toContain('/new?uploadType=media');
  });
});

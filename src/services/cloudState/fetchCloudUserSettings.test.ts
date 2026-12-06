import { describe, expect, it, vi } from 'vitest';
import { fetchCloudUserSettings } from './hydrationAndSettings';

const getDoc = vi.hoisted(() => vi.fn());
vi.mock('../../firebase/core', () => ({ db: {} }));
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('firebase/firestore')>()),
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  getDoc,
}));

const missing = { exists: () => false };
const found = (data: object) => ({ exists: () => true, data: () => data });
const offline = new Error('client is offline');

describe('fetchCloudUserSettings', () => {
  it('returns null only when both documents are missing', async () => {
    getDoc.mockResolvedValue(missing);
    await expect(fetchCloudUserSettings('u1')).resolves.toBeNull();
  });

  it('throws when the reads fail', async () => {
    getDoc.mockRejectedValue(offline);
    await expect(fetchCloudUserSettings('u1')).rejects.toThrow('offline');
  });

  it('throws on a partial failure instead of returning half an account', async () => {
    getDoc.mockImplementation(async (path: string) => {
      if (path.endsWith('profile')) throw offline;
      return found({ targetCups: 8 });
    });
    await expect(fetchCloudUserSettings('u1')).rejects.toThrow('offline');
  });
});

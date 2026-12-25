import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE_WARN_BYTES, reportProfilePayloadSize } from './profileSizeTelemetry';
import { saveCloudUserSettings } from './saveCloudUserSettings';

const { setDoc } = vi.hoisted(() => ({ setDoc: vi.fn().mockResolvedValue(undefined) }));
const transaction = { get: async () => ({ data: () => undefined }), set: setDoc };
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({})), serverTimestamp: () => 'TS', setDoc,
  FieldPath: class {}, writeBatch: vi.fn(),
  runTransaction: (_db: unknown, run: (tx: object) => Promise<void>) => run(transaction),
}));
vi.mock('../../firebase/core', () => ({ db: {} }));

// {"a":""} is 8 bytes.
const ofBytes = (bytes: number) => ({ a: 'x'.repeat(bytes - 8) });

describe('settings/profile size telemetry', () => {
  afterEach(() => { vi.restoreAllMocks(); setDoc.mockClear(); });

  it('counts UTF-8 bytes, not characters', () => {
    expect(reportProfilePayloadSize({ a: 'ماء' })).toBe(14);
  });

  it('warns only above 650 KB, without logging content', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    reportProfilePayloadSize(ofBytes(PROFILE_WARN_BYTES));
    expect(warn).not.toHaveBeenCalled();
    reportProfilePayloadSize(ofBytes(PROFILE_WARN_BYTES + 1));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0])).not.toContain('xxx');
  });

  it('measures the payload on the way to Firestore and still writes it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const memories = [{ id: 'm', text: 'م'.repeat(PROFILE_WARN_BYTES / 2) }];
    await expect(saveCloudUserSettings('u', { memories } as never)).resolves.toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(setDoc).toHaveBeenCalledTimes(1);
  });

  it('never blocks a save when measuring fails', async () => {
    vi.spyOn(TextEncoder.prototype, 'encode').mockImplementation(() => { throw new Error('no encoder'); });
    await expect(saveCloudUserSettings('u', { quietMode: 'normal' })).resolves.toBe(true);
    expect(setDoc).toHaveBeenCalledTimes(1);
  });
});

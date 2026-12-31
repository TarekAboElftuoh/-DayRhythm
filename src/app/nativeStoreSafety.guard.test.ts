import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string) =>
  readFileSync(`native/android-webkit/app/src/main/java/app/dayrhythm/mobile/${name}.java`, 'utf8');

describe('native store safety', () => {
  // Native audit P1-3.
  it('refuses a rolled-back bundle before opening the download', () => {
    const code = read('WebOtaExtractor');
    const refused = code.indexOf('expectedSha256.equals(prefs.getString("ota_failed"');
    expect(refused).toBeGreaterThan(-1);
    expect(refused).toBeLessThan(code.indexOf('openTrustedDownload'));
  });

  // Native audit P1-8.
  it('never returns a partly read database', () => {
    expect(read('LocalSqliteStore')).toMatch(/catch \(Exception failure\) \{[\s\S]{0,200}?return "";/);
  });

  // Native audit P1-7.
  it('retries a refused Firestore request with a new token', () => {
    expect(read('FirestoreSignalTransport')).toContain('.authenticator(');
  });
});

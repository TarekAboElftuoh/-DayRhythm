import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Release and Android privacy rules that no compiler checks, read from the shipped sources. */
const ANDROID = 'native/android-webkit/app/src/main/';
const JAVA = `${ANDROID}java/app/dayrhythm/mobile/`;
const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const workflow = read('.github/workflows/build-apps.yml');

describe('release security', () => {
  it('passes no secret except the public OAuth client id to the web bundle', () => {
    const injected = [...workflow.matchAll(/^\s*(VITE_\w+):.*\b(?:secrets|vars)\./gm)].map((m) => m[1]);
    expect(injected).toEqual(['VITE_GOOGLE_OAUTH_CLIENT_ID']);
  });

  it('does not hand the sync broker token to the Windows build', () => {
    expect(workflow).not.toContain('SPIRC_AUTH_TOKEN');
  });

  it('publishes one run at a time and marks only the highest version as latest', () => {
    expect(workflow).toContain('group: publish-release');
    expect(workflow).toMatch(/release edit "\$TAG" .*--draft=false --latest=false/);
    expect(workflow).toMatch(/release edit "\$NEWEST" .*--latest$/m);
  });

  it('trusts only the certificate CI signs with', () => {
    const allowlist = read(`${JAVA}ApkCertAllowlist.java`);
    const ciPin = /ANDROID_CERT_SHA256 \|\| '([0-9a-f]{64})'/.exec(workflow)?.[1];
    expect(ciPin).toBeTruthy();
    expect(allowlist.match(/[0-9a-f]{64}/g)).toEqual([ciPin]);
  });
});

describe('Android account data', () => {
  it('stays out of Android backup', () => {
    expect(read(`${ANDROID}AndroidManifest.xml`)).toContain('android:allowBackup="false"');
  });

  it('is deleted when the web app reports sign-out with an empty account', () => {
    expect(read('src/app/useClockAndNativeAuthEffects.ts')).toContain("setCloudAuth?.('{}')");
    const auth = read(`${JAVA}FirebaseRestAuth.java`);
    expect(auth).toMatch(/if \(o\.length\(\) == 0\) \{[^}]*idToken = null;[^}]*queueWipe\(\);[^}]*\}/);
    expect(read(`${JAVA}LocalSqliteStore.java`)).toMatch(/void queueWipe\(\)[\s\S]*?close\(\);\s*SQLiteDatabase\.deleteDatabase\(/);
  });
});
